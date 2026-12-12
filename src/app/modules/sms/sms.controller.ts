import { Request, Response } from 'express';
import twilio from 'twilio';
import config from '../../config';
import catchAsync from '../../utils/catchAsync';
import { clearPhoneOptOut, markPhoneOptedOut } from './sms.client';
import { OPT_IN_KEYWORDS, OPT_OUT_KEYWORDS } from './sms.constants';

const EMPTY_TWIML = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';

// The URL Twilio signed: TWILIO_WEBHOOK_URL when set, else this request's own
// URL (protocol/host from the local proxy's X-Forwarded-* headers, see the
// 'trust proxy' setting in app.ts).
const signedUrl = (req: Request) =>
    config.twilio.webhook_url || `${req.protocol}://${req.get('host')}${req.originalUrl}`;

// POST /sms/inbound: the Messaging Service's incoming-message webhook. Twilio
// (Advanced Opt-Out) already answers STOP/HELP/START and blocks texts to
// opted-out numbers; this keeps smsOptedOutAt in step so alerts skip them.
// Replies with empty TwiML (no extra text back).
const inbound = catchAsync(async (req: Request, res: Response) => {
    const authToken = config.twilio.auth_token;
    const signature = req.get('X-Twilio-Signature') ?? '';
    const params = (req.body ?? {}) as Record<string, unknown>;
    if (!authToken || !signature || !twilio.validateRequest(authToken, signature, signedUrl(req), params)) {
        console.warn(
            authToken
                ? `Rejected an inbound SMS webhook with a missing or invalid signature (${signedUrl(req)}).`
                : 'Rejected an inbound SMS webhook: TWILIO_AUTH_TOKEN is not set, so it cannot be verified.',
        );
        res.status(403).type('text/plain').send('Invalid Twilio signature');
        return;
    }

    const from = String(params.From ?? '').trim();
    const optOutType = String(params.OptOutType ?? '').trim().toUpperCase();
    const keyword = String(params.Body ?? '').trim().toUpperCase();

    if (from) {
        if (optOutType === 'STOP' || (!optOutType && OPT_OUT_KEYWORDS.includes(keyword))) {
            await markPhoneOptedOut(from);
        } else if (optOutType === 'START' || (!optOutType && OPT_IN_KEYWORDS.includes(keyword))) {
            await clearPhoneOptOut(from);
        }
    }

    res.status(200).type('text/xml').send(EMPTY_TWIML);
});

export const smsController = { inbound };
