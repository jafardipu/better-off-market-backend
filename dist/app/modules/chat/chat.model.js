"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Chat = void 0;
const mongoose_1 = require("mongoose");
const chatSchema = new mongoose_1.Schema({
    participants: [
        { type: mongoose_1.Schema.Types.ObjectId, ref: 'User', required: true },
    ],
    status: { type: String, enum: ['accepted'], default: 'accepted' },
}, { timestamps: true });
chatSchema.index({ participants: 1 });
// Chat list: a user's chats, most recently active first.
chatSchema.index({ participants: 1, updatedAt: -1 });
exports.Chat = (0, mongoose_1.model)('Chat', chatSchema);
