import catchAsync from '../../utils/catchAsync';
import { Request, Response } from 'express';
import { authServices } from './auth.service';
import sendResponse from '../../utils/sendResponse';
import httpStatus from 'http-status';
import {
  REFRESH_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE_MAX_AGE,
  refreshTokenCookieOptions,
} from './auth.utils';

// login
const login = catchAsync(async (req: Request, res: Response) => {
  const result = await authServices.login(req.body, req);
  const { refreshToken } = result;
  res.cookie(REFRESH_TOKEN_COOKIE, refreshToken, {
    ...refreshTokenCookieOptions(),
    maxAge: REFRESH_TOKEN_COOKIE_MAX_AGE,
  });

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Logged in successfully',
    data: result,
  });
});

// logout: clears the refresh-token cookie. No auth, so it also works with an
// expired access token.
const logout = catchAsync(async (req: Request, res: Response) => {
  const options = refreshTokenCookieOptions();
  res.clearCookie(REFRESH_TOKEN_COOKIE, options);
  // Also clear a host-only copy set before COOKIE_DOMAIN was configured.
  if (options.domain) {
    const hostOnly = { ...options };
    delete hostOnly.domain;
    res.clearCookie(REFRESH_TOKEN_COOKIE, hostOnly);
  }

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Logged out successfully',
    data: null,
  });
});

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
const changePassword = catchAsync(async (req: Request, res: Response) => {
  const result = await authServices.changePassword(req?.user?.userId, req.body);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Password changed successfully',
    data: result,
  });
});

// forgot password
const forgotPassword = catchAsync(async (req: Request, res: Response) => {
  const result = await authServices.forgotPassword(req?.body?.email);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'An OTP sent to your email!',
    data: result,
  });
});

// reset password
const resetPassword = catchAsync(async (req: Request, res: Response) => {
  const result = await authServices.resetPassword(
    req?.headers?.token as string,
    req?.body,
  );
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Password reset successfully',
    data: result,
  });
});

// refresh token
const refreshToken = catchAsync(async (req: Request, res: Response) => {
  const { refreshToken } = req.cookies || req.headers;
  const result = await authServices.refreshToken(refreshToken);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Access token retrieved successfully',
    data: result,
  });
});

const resetPasswordLink = catchAsync(async (req: Request, res: Response) => {
  const token = req.query.token;
  const result = await authServices.resetPasswordLink(token as string);

  res.render('resetPasswordPage', {
    // resetUrl: `${config.server_url}/auth/reset-password`,
    token,
  });
});

export const authControllers = {
  login,
  logout,
  changePassword,
  forgotPassword,
  resetPassword,
  refreshToken,
  // googleLogin,
  resetPasswordLink,
};
