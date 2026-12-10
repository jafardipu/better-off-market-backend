"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Message = void 0;
const mongoose_1 = require("mongoose");
const messageSchema = new mongoose_1.Schema({
    chatId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Chat', required: true },
    senderId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'User', required: true },
    receiverId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'User', required: true },
    text: { type: String, default: null },
    images: { type: [{ url: String }], default: [] },
    propertyInfo: {
        type: {
            _id: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Property', required: true },
            address: { type: String, required: true },
            image: { type: String },
        },
        default: undefined,
        required: false,
    },
    seen: { type: Boolean, default: false },
}, { timestamps: true });
messageSchema.index({ chatId: 1, createdAt: -1 });
messageSchema.index({ senderId: 1, receiverId: 1 });
// Unread counts in the chat list and the seen handler's updateMany.
messageSchema.index({ chatId: 1, receiverId: 1, seen: 1 });
exports.Message = (0, mongoose_1.model)('Message', messageSchema);
