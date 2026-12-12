import { Request } from 'express';

// The caller's IP: behind the local reverse proxy it comes from
// X-Forwarded-For (app.ts trusts that header only from loopback), otherwise
// from the socket. "::ffff:1.2.3.4" is shown as "1.2.3.4".
export const clientIp = (req: Request): string =>
    String(req.ip ?? req.socket?.remoteAddress ?? '').replace(/^::ffff:/, '');
