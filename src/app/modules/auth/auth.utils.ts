import jwt, { JwtPayload, SignOptions } from 'jsonwebtoken';
import { CookieOptions } from 'express';
import config from '../../config';

export const REFRESH_TOKEN_COOKIE = 'refreshToken';
export const REFRESH_TOKEN_COOKIE_MAX_AGE = 365 * 24 * 60 * 60 * 1000; // 1 year

// Shared by login (set) and logout (clear); the browser only removes the
// cookie when name, path, domain, sameSite and secure all match.
// - COOKIE_DOMAIN (e.g. ".example.com") shares the cookie with sibling
//   subdomains such as admin.example.com; unset = host-only cookie.
// - Production uses SameSite=None, which browsers accept only with Secure.
// maxAge is left out on purpose: Express 4 clearCookie would re-set the
// cookie with a future expiry if it were passed.
export const refreshTokenCookieOptions = (): CookieOptions => {
  const isProduction = config.NODE_ENV === 'production';
  return {
    httpOnly: true,
    path: '/',
    secure: isProduction,
    ...(isProduction ? { sameSite: 'none' as const } : {}),
    ...(config.cookie_domain ? { domain: config.cookie_domain } : {}),
  };
};

export const createToken = (
  jwtPayload: { userId: string; role: string, name: string, email: string },
  secret: string,
  expiresIn: string,
) => {
  return jwt.sign(jwtPayload, secret, {
    expiresIn: expiresIn as SignOptions['expiresIn'],
  });
};

export const verifyToken = (token: string, secret: string) => {
  return jwt.verify(token, secret) as JwtPayload;
};
