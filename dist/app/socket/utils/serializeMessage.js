"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.serializeMessage = void 0;
const serializeMessage = (msg) => {
    var _a, _b, _c, _d;
    return (Object.assign({ _id: msg._id.toString(), sender: msg.senderId.toString(), receiver: msg.receiverId.toString(), text: (_a = msg.text) !== null && _a !== void 0 ? _a : '', imageUrl: ((_b = msg.images) !== null && _b !== void 0 ? _b : []).map((img) => img.url), createdAt: msg.createdAt, updatedAt: msg.updatedAt, seen: msg.seen, chat: msg.chatId.toString() }, (((_c = msg.propertyInfo) === null || _c === void 0 ? void 0 : _c._id) && ((_d = msg.propertyInfo) === null || _d === void 0 ? void 0 : _d.address)
        ? {
            propertyInfo: Object.assign({ _id: msg.propertyInfo._id.toString(), address: msg.propertyInfo.address }, (msg.propertyInfo.image
                ? { image: msg.propertyInfo.image }
                : {})),
        }
        : {})));
};
exports.serializeMessage = serializeMessage;
