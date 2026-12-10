"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getAllOnlineUserIds = exports.removeUserSocket = exports.addUserSocket = void 0;
// userId → ids of all that user's connected sockets (tabs, devices, reconnects).
// Only used for presence; messages to a user go to the room named after their
// userId, which socket.io keeps up to date on its own.
const userSockets = new Map();
const addUserSocket = (userId, socketId) => {
    let sockets = userSockets.get(userId);
    if (!sockets) {
        sockets = new Set();
        userSockets.set(userId, sockets);
    }
    sockets.add(socketId);
};
exports.addUserSocket = addUserSocket;
// Removes only this socket. The user goes offline when their last socket is gone,
// so a late disconnect of an old socket never affects a newer one.
const removeUserSocket = (userId, socketId) => {
    const sockets = userSockets.get(userId);
    if (!sockets)
        return;
    sockets.delete(socketId);
    if (sockets.size === 0) {
        userSockets.delete(userId);
    }
};
exports.removeUserSocket = removeUserSocket;
const getAllOnlineUserIds = () => Array.from(userSockets.entries())
    .filter(([, sockets]) => sockets.size > 0)
    .map(([userId]) => userId);
exports.getAllOnlineUserIds = getAllOnlineUserIds;
