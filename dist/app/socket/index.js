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
const socket_io_1 = require("socket.io");
const auth_socket_1 = require("./middleware/auth.socket");
const onlineUser_handlers_1 = require("./handlers/onlineUser.handlers");
const massagePage_handlers_1 = __importDefault(require("./handlers/massagePage.handlers"));
const chatList_handlers_1 = __importDefault(require("./handlers/chatList.handlers"));
const seenMessages_handlers_1 = __importDefault(require("./handlers/seenMessages.handlers"));
const sendMessage_handlers_1 = __importDefault(require("./handlers/sendMessage.handlers"));
const getReceiverId_1 = __importDefault(require("./services/getReceiverId"));
const onlineUsers_1 = require("./utils/onlineUsers");
const io_1 = require("./utils/io");
const handleTyping = (io, socket, chatId, isTyping) => __awaiter(void 0, void 0, void 0, function* () {
    if (!chatId)
        return;
    const receiverId = yield (0, getReceiverId_1.default)(chatId, socket.data.userId);
    if (!receiverId)
        return;
    // namespaced per-chat, matches frontend's `typing::${chatId}` listener;
    // the receiver's room reaches all their tabs/devices
    io.to(receiverId).emit(`typing::${chatId}`, {
        userId: socket.data.userId,
        isTyping,
    });
});
const initializeSocket = (server) => __awaiter(void 0, void 0, void 0, function* () {
    const io = new socket_io_1.Server(server, { cors: { origin: '*' } });
    (0, io_1.setIO)(io);
    io.use(auth_socket_1.socketAuthMiddleware);
    io.on('connection', (socket) => __awaiter(void 0, void 0, void 0, function* () {
        var _a;
        const userId = (_a = socket.data) === null || _a === void 0 ? void 0 : _a.userId;
        if (!userId) {
            console.warn(`Socket ${socket.id} connected without userId — disconnecting`);
            socket.disconnect();
            return;
        }
        // Every push to a user goes to the room named after their userId, which
        // holds all their sockets; socket.io removes the socket on disconnect.
        socket.join(userId);
        (0, onlineUsers_1.addUserSocket)(userId, socket.id);
        (0, onlineUser_handlers_1.broadcastOnlineUsers)(io); // auto-broadcast — frontend never asks explicitly
        socket.on('message_page', (payload, callback) => (0, massagePage_handlers_1.default)(socket, payload, userId, callback));
        socket.on('my_chat_list', (payload, callback) => (0, chatList_handlers_1.default)(socket, payload, callback));
        socket.on('seen', (payload, callback) => (0, seenMessages_handlers_1.default)(io, payload === null || payload === void 0 ? void 0 : payload.chatId, socket.data, callback));
        socket.on('send_message', (payload, callback) => (0, sendMessage_handlers_1.default)(io, payload, socket.data, callback));
        // single unified event, matches frontend's { chatId, isTyping } payload
        socket.on('typing', (payload) => handleTyping(io, socket, payload === null || payload === void 0 ? void 0 : payload.chatId, Boolean(payload === null || payload === void 0 ? void 0 : payload.isTyping)).catch((err) => console.error('typing error:', err)));
        socket.on('disconnect', () => {
            // Only this socket goes; the user stays online while another remains.
            (0, onlineUsers_1.removeUserSocket)(userId, socket.id);
            (0, onlineUser_handlers_1.broadcastOnlineUsers)(io); // also update everyone when someone goes offline
        });
    }));
    return io;
});
exports.default = initializeSocket;
