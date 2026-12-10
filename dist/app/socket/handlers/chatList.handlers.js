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
exports.pushChatLists = exports.pushChatList = exports.CHAT_LIST_PUSH_LIMIT = void 0;
const callbackFn_1 = __importDefault(require("../utils/callbackFn"));
const getChatList_1 = require("../services/getChatList");
// Size of the chat lists pushed after send_message / seen. The website asks
// for 100, so a smaller push would shrink its sidebar.
exports.CHAT_LIST_PUSH_LIMIT = 100;
// my_chat_list: replies to the socket that asked (emit + ack).
const getChatList = (socket, payload, callback) => __awaiter(void 0, void 0, void 0, function* () {
    const { page = 1, limit = 10 } = payload !== null && payload !== void 0 ? payload : {};
    try {
        const chatList = yield (0, getChatList_1.getMyChatList)(socket.data.userId, page, limit);
        socket.emit('chat_list', chatList);
        (0, callbackFn_1.default)(callback, {
            success: true,
            message: 'Chat list fetched successfully',
            data: chatList,
        });
    }
    catch (error) {
        (0, callbackFn_1.default)(callback, { success: false, message: error === null || error === void 0 ? void 0 : error.message });
    }
});
// Pushes a fresh chat list to every socket of the user (their room).
// Never throws, so callers can await it without a try/catch.
const pushChatList = (io, userId) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const chatList = yield (0, getChatList_1.getMyChatList)(userId, 1, exports.CHAT_LIST_PUSH_LIMIT);
        io.to(userId).emit('chat_list', chatList);
    }
    catch (error) {
        console.error(`chat_list push to user ${userId} failed:`, error);
    }
});
exports.pushChatList = pushChatList;
// Pushes to each distinct user in parallel.
const pushChatLists = (io, userIds) => Promise.all(Array.from(new Set(userIds.filter(Boolean))).map((userId) => (0, exports.pushChatList)(io, userId)));
exports.pushChatLists = pushChatLists;
exports.default = getChatList;
