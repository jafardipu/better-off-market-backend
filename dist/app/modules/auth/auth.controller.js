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
exports.authControllers = void 0;
const catchAsync_1 = __importDefault(require("../../utils/catchAsync"));
const auth_service_1 = require("./auth.service");
const sendResponse_1 = __importDefault(require("../../utils/sendResponse"));
const http_status_1 = __importDefault(require("http-status"));
const auth_utils_1 = require("./auth.utils");
// login
const login = (0, catchAsync_1.default)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const result = yield auth_service_1.authServices.login(req.body, req);
    const { refreshToken } = result;
    res.cookie(auth_utils_1.REFRESH_TOKEN_COOKIE, refreshToken, Object.assign(Object.assign({}, (0, auth_utils_1.refreshTokenCookieOptions)()), { maxAge: auth_utils_1.REFRESH_TOKEN_COOKIE_MAX_AGE }));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: 'Logged in successfully',
        data: result,
    });
}));
// logout: clears the refresh-token cookie. No auth, so it also works with an
// expired access token.
const logout = (0, catchAsync_1.default)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const options = (0, auth_utils_1.refreshTokenCookieOptions)();
    res.clearCookie(auth_utils_1.REFRESH_TOKEN_COOKIE, options);
    // Also clear a host-only copy set before COOKIE_DOMAIN was configured.
    if (options.domain) {
        const hostOnly = Object.assign({}, options);
        delete hostOnly.domain;
        res.clearCookie(auth_utils_1.REFRESH_TOKEN_COOKIE, hostOnly);
    }
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: 'Logged out successfully',
        data: null,
    });
}));
// const googleLogin = catchAsync(async (req: Request, res: Response) => {
//   const result = await authServices.googleLogin(req.body, req);
//   const { refreshToken } = result;
//   // eslint-disable-next-line @typescript-eslint/no-explicit-any
//   const cookieOptions: any = {
//     secure: false,
//     httpOnly: true,
//     maxAge: 31536000000,
//   };
//   if (config.NODE_ENV === 'production') {
//     cookieOptions.sameSite = 'none';
//   }
//   res.cookie('refreshToken', refreshToken, cookieOptions);
//   sendResponse(res, {
//     statusCode: httpStatus.OK,
//     success: true,
//     message: 'Logged in successfully',
//     data: result,
//   });
// });
// change password
const changePassword = (0, catchAsync_1.default)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const result = yield auth_service_1.authServices.changePassword((_a = req === null || req === void 0 ? void 0 : req.user) === null || _a === void 0 ? void 0 : _a.userId, req.body);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: 'Password changed successfully',
        data: result,
    });
}));
// forgot password
const forgotPassword = (0, catchAsync_1.default)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const result = yield auth_service_1.authServices.forgotPassword((_a = req === null || req === void 0 ? void 0 : req.body) === null || _a === void 0 ? void 0 : _a.email);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: 'An OTP sent to your email!',
        data: result,
    });
}));
// reset password
const resetPassword = (0, catchAsync_1.default)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const result = yield auth_service_1.authServices.resetPassword((_a = req === null || req === void 0 ? void 0 : req.headers) === null || _a === void 0 ? void 0 : _a.token, req === null || req === void 0 ? void 0 : req.body);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: 'Password reset successfully',
        data: result,
    });
}));
// refresh token
const refreshToken = (0, catchAsync_1.default)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { refreshToken } = req.cookies || req.headers;
    const result = yield auth_service_1.authServices.refreshToken(refreshToken);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: 'Access token retrieved successfully',
        data: result,
    });
}));
const resetPasswordLink = (0, catchAsync_1.default)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const token = req.query.token;
    const result = yield auth_service_1.authServices.resetPasswordLink(token);
    res.render('resetPasswordPage', {
        // resetUrl: `${config.server_url}/auth/reset-password`,
        token,
    });
}));
exports.authControllers = {
    login,
    logout,
    changePassword,
    forgotPassword,
    resetPassword,
    refreshToken,
    // googleLogin,
    resetPasswordLink,
};
