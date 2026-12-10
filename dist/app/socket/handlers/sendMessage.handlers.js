"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const callbackFn_1 = __importDefault(require("../utils/callbackFn"));
const chat_model_1 = require("../../modules/chat/chat.model");
const message_model_1 = require("../../modules/message/message.model");
const serializeMessage_1 = require("../utils/serializeMessage");
const chatList_handlers_1 = require("./chatList.handlers");
const user_models_1 = require("../../modules/user/user.models");
const properties_models_1 = require("../../modules/properties/properties.models");
const activityEmail_1 = require("../../utils/activityEmail");
const config_1 = __importDefault(require("../../config"));
// NEW FLOW: buyer activity tracking
const buyerActivity_utils_1 = require("../../modules/buyerActivity/buyerActivity.utils");
// Same format as the chat's listing card: "Street, City, ST 12345".
const formatListingAddress = (listing) => [listing.streetAddress, listing.city, [listing.state, listing.zipCode].filter(Boolean).join(' ')]
    .filter(Boolean)
    .join(', ');
// Emails the receiver about a new message, with a link that opens the conversation.
// A message sent from a listing's "Message Seller" button (propertyInfo) also
// shows that listing's address, linked to the listing on the website.
const sendNewMessageEmail = (senderId, payload, propertyInfo) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b;
    const [sender, receiverUser, listing] = yield Promise.all([
        user_models_1.User.findById(senderId).select('name'),
        user_models_1.User.findById(payload.receiver).select('name email'),
        // The address and link come from the listing itself. Deleted listings
        // aren't found, so the email never links to a page that 404s.
        propertyInfo
            ? properties_models_1.Property.findById(propertyInfo._id)
                .select('streetAddress city state zipCode')
                .lean()
                .catch(() => null)
            : null,
    ]);
    const property = propertyInfo && Object.assign({ address: (listing && formatListingAddress(listing)) || propertyInfo.address }, (listing
        ? { url: `${config_1.default.client_Url}/properties-list/${encodeURIComponent(String(listing._id))}` }
        : {}));
    const preview = ((_a = payload.text) === null || _a === void 0 ? void 0 : _a.trim())
        ? payload.text.trim().slice(0, 180)
        : ((_b = payload.imageUrl) === null || _b === void 0 ? void 0 : _b.length)
            ? 'Sent you an image'
            : 'Sent you a message';
    (0, activityEmail_1.sendActivityEmail)({
        to: receiverUser === null || receiverUser === void 0 ? void 0 : receiverUser.email,
        userName: receiverUser === null || receiverUser === void 0 ? void 0 : receiverUser.name,
        subject: 'You received a new message',
        title: 'New Message',
        body: `${(sender === null || sender === void 0 ? void 0 : sender.name) || 'Someone'} sent you a message.`,
        detailLabel: 'Message',
        detailValue: preview,
        actionUrl: `${config_1.default.client_Url}/message?user=${encodeURIComponent(senderId)}`,
        actionLabel: 'Open Messages',
        property,
    });
});
const sendMessage = (io, payload, user, callback) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c, _d, _e, _f, _g, _h;
    try {
        let chatId = payload.chatId;
        if (!chatId) {
            let chat = yield chat_model_1.Chat.findOne({
                participants: { $all: [user.userId, payload.receiver], $size: 2 },
            });
            if (!chat) {
                chat = yield chat_model_1.Chat.create({
                    status: 'accepted',
                    participants: [user.userId, payload.receiver],
                });
            }
            chatId = chat._id.toString();
        }
        const propertyId = (_b = (_a = payload.propertyInfo) === null || _a === void 0 ? void 0 : _a._id) === null || _b === void 0 ? void 0 : _b.trim();
        const propertyAddress = (_d = (_c = payload.propertyInfo) === null || _c === void 0 ? void 0 : _c.address) === null || _d === void 0 ? void 0 : _d.trim();
        const propertyImage = (_f = (_e = payload.propertyInfo) === null || _e === void 0 ? void 0 : _e.image) === null || _f === void 0 ? void 0 : _f.trim();
        const propertyInfo = propertyId && propertyAddress
            ? Object.assign({ _id: propertyId, address: propertyAddress }, (propertyImage ? { image: propertyImage } : {})) : undefined;
        const message = yield message_model_1.Message.create(Object.assign({ chatId, senderId: user.userId, receiverId: payload.receiver, text: (_g = payload.text) !== null && _g !== void 0 ? _g : null, images: ((_h = payload.imageUrl) === null || _h === void 0 ? void 0 : _h.length)
                ? payload.imageUrl.map((url) => ({ url }))
                : [] }, (propertyInfo ? { propertyInfo } : {})));
        // NEW FLOW: buyer activity tracking — a message started from a listing's
        // "Message seller" button (propertyInfo._id) counts when it goes from a
        // non-seller TO that listing's seller. Without a listing, it counts on
        // the receiver's listings the sender already has activity or an offer
        // on. Checked inside; never throws.
        if (propertyId) {
            void (0, buyerActivity_utils_1.recordBuyerMessagedSeller)(user.userId, payload.receiver, propertyId);
        }
        else {
            void (0, buyerActivity_utils_1.recordBuyerMessagedSellerWithoutListing)(user.userId, payload.receiver, message.createdAt);
        }
        yield chat_model_1.Chat.findByIdAndUpdate(chatId, { updatedAt: new Date() });
        const serialized = (0, serializeMessage_1.serializeMessage)(message);
        // namespaced event, raw message object — matches frontend exactly.
        // Rooms reach every tab/device of both users; a socket in both rooms
        // gets it once.
        io.to([user.userId, payload.receiver]).emit(`new-message::${chatId}`, serialized);
        yield (0, chatList_handlers_1.pushChatLists)(io, [user.userId, payload.receiver]);
        // The email is not awaited, so the sender's ack doesn't wait for it.
        if (payload.receiver && payload.receiver !== user.userId) {
            void sendNewMessageEmail(user.userId, payload, propertyInfo).catch((error) => {
                console.error('New message email failed:', error);
            });
        }
        (0, callbackFn_1.default)(callback, {
            success: true,
            message: 'Message sent successfully',
            data: serialized,
        });
    }
    catch (error) {
        (0, callbackFn_1.default)(callback, { success: false, message: error === null || error === void 0 ? void 0 : error.message });
    }
});
exports.default = sendMessage;
