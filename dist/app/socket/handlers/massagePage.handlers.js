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
const user_models_1 = require("../../modules/user/user.models");
const chat_model_1 = require("../../modules/chat/chat.model");
const message_model_1 = require("../../modules/message/message.model");
const serializeMessage_1 = require("../utils/serializeMessage");
// message_page: one page of the conversation with payload.userId, newest page
// first, oldest → newest within the page. Replies to the socket that asked.
const MessagePageHandlers = (socket, payload, currentUserId, callback) => __awaiter(void 0, void 0, void 0, function* () {
    const { userId, page = 1, limit = 10 } = payload !== null && payload !== void 0 ? payload : {};
    if (!userId) {
        return (0, callbackFn_1.default)(callback, { success: false, message: 'userId is required' });
    }
    const skip = (page - 1) * limit;
    // Query by chat so the { chatId: 1, createdAt: -1 } index serves both the
    // filter and the sort. Same participant filter as send_message. All chats
    // between the pair are included, in case a race ever created two.
    const loadMessages = () => __awaiter(void 0, void 0, void 0, function* () {
        const chats = yield chat_model_1.Chat.find({
            participants: { $all: [currentUserId, userId], $size: 2 },
        }).select('_id');
        if (!chats.length) {
            return { messages: [], total: 0 };
        }
        const filter = { chatId: { $in: chats.map((chat) => chat._id) } };
        const [messages, total] = yield Promise.all([
            message_model_1.Message.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
            message_model_1.Message.countDocuments(filter),
        ]);
        return { messages, total };
    });
    try {
        const [receiver, { messages, total }] = yield Promise.all([
            user_models_1.User.findById(userId).select('_id'),
            loadMessages(),
        ]);
        if (!receiver) {
            return (0, callbackFn_1.default)(callback, { success: false, message: 'User not found!' });
        }
        const response = {
            data: messages.map(serializeMessage_1.serializeMessage).reverse(),
            meta: {
                page,
                limit,
                total,
                totalPage: Math.ceil(total / limit),
                hasMore: skip + messages.length < total,
            },
            userId,
        };
        socket.emit('message', response);
        (0, callbackFn_1.default)(callback, {
            success: true,
            message: 'Messages fetched successfully',
            data: response,
        });
    }
    catch (error) {
        console.error('Error in message_page event:', error);
        (0, callbackFn_1.default)(callback, { success: false, message: error === null || error === void 0 ? void 0 : error.message });
    }
});
exports.default = MessagePageHandlers;
