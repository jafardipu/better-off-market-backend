"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const index_1 = __importDefault(require("../config/index"));
// Sets req.user when the request carries a valid Bearer token. With no token,
// or an invalid or expired one, the request simply continues as a guest.
// Unlike auth(), this never rejects a request.
const optionalAuth = () => (req, _res, next) => {
    var _a, _b;
    const token = (_b = (_a = req.headers) === null || _a === void 0 ? void 0 : _a.authorization) === null || _b === void 0 ? void 0 : _b.split(' ')[1];
    if (token) {
        try {
            req.user = jsonwebtoken_1.default.verify(token, index_1.default.jwt_access_secret);
        }
        catch (_c) {
            // Invalid or expired token: treat the request as a guest.
        }
    }
    next();
};
exports.default = optionalAuth;
