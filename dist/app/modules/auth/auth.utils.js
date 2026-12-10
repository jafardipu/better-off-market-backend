"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.verifyToken = exports.createToken = exports.refreshTokenCookieOptions = exports.REFRESH_TOKEN_COOKIE_MAX_AGE = exports.REFRESH_TOKEN_COOKIE = void 0;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const config_1 = __importDefault(require("../../config"));
exports.REFRESH_TOKEN_COOKIE = 'refreshToken';
exports.REFRESH_TOKEN_COOKIE_MAX_AGE = 365 * 24 * 60 * 60 * 1000; // 1 year
// Shared by login (set) and logout (clear); the browser only removes the
// cookie when name, path, domain, sameSite and secure all match.
// - COOKIE_DOMAIN (e.g. ".example.com") shares the cookie with sibling
//   subdomains such as admin.example.com; unset = host-only cookie.
// - Production uses SameSite=None, which browsers accept only with Secure.
// maxAge is left out on purpose: Express 4 clearCookie would re-set the
// cookie with a future expiry if it were passed.
const refreshTokenCookieOptions = () => {
    const isProduction = config_1.default.NODE_ENV === 'production';
    return Object.assign(Object.assign({ httpOnly: true, path: '/', secure: isProduction }, (isProduction ? { sameSite: 'none' } : {})), (config_1.default.cookie_domain ? { domain: config_1.default.cookie_domain } : {}));
};
exports.refreshTokenCookieOptions = refreshTokenCookieOptions;
const createToken = (jwtPayload, secret, expiresIn) => {
    return jsonwebtoken_1.default.sign(jwtPayload, secret, {
        expiresIn: expiresIn,
    });
};
exports.createToken = createToken;
const verifyToken = (token, secret) => {
    return jsonwebtoken_1.default.verify(token, secret);
};
exports.verifyToken = verifyToken;
