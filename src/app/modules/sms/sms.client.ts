import twilio from 'twilio';
import config from '../../config';
import GetInTouch from '../getInTouch/getInTouch.models';
import { SMS_CONFIRMATION_TEXT, TWILIO_UNSUBSCRIBED_RECIPIENT } from './sms.constants';

// Sending is on only with SMS_ALERTS_ENABLED=true and all three Twilio values
// set. While off nothing is sent and that is logged once per process.

const missingTwilioSettings = () =>
    [
        ['TWILIO_ACCOUNT_SID', config.twilio.account_sid],
        ['TWILIO_AUTH_TOKEN', config.twilio.auth_token],
        ['TWILIO_MESSAGING_SERVICE_SID', config.twilio.messaging_service_sid],
    ]
        .filter(([, value]) => !value)
        .map(([name]) => name);

let offLogged = false;

export const isSmsSendingOn = (): boolean => {
    const missing = missingTwilioSettings();
    const on = config.sms_alerts_enabled && missing.length === 0;
    if (!on && !offLogged) {
        offLogged = true;
        console.info(
            config.sms_alerts_enabled
                ? `SMS alerts are on but Twilio is not configured (missing ${missing.join(', ')}): no texts are sent.`
                : 'SMS alerts are off (SMS_ALERTS_ENABLED is not true): phones and consent are saved, no texts are sent.',
        );
    }
    return on;
};

let client: twilio.Twilio | null = null;
const twilioClient = () => {
    if (!client) client = twilio(config.twilio.account_sid, config.twilio.auth_token);
    return client;
};

export type SmsResult =
    | { sent: true; sid: string }
    | { sent: false; skipped: true }
    | { sent: false; skipped?: false; code?: number; error: string };

// STOP (by text reply, or Twilio refusing with 21610) applies to every
// subscription with that phone, unsubscribed ones included.
export const markPhoneOptedOut = (phone: string, at: Date = new Date()) =>
    GetInTouch.updateMany({ phone }, { $set: { smsOptedOutAt: at } });

export const clearPhoneOptOut = (phone: string) =>
    GetInTouch.updateMany({ phone, smsOptedOutAt: { $exists: true } }, { $unset: { smsOptedOutAt: 1 } });

// Never throws. mediaUrl must be a public URL (Twilio downloads it).
export const sendSms = async ({
    to,
    body,
    mediaUrl,
}: {
    to: string;
    body: string;
    mediaUrl?: string | null;
}): Promise<SmsResult> => {
    if (!isSmsSendingOn()) return { sent: false, skipped: true };
    try {
        const message = await twilioClient().messages.create({
            to,
            body,
            messagingServiceSid: config.twilio.messaging_service_sid,
            ...(mediaUrl ? { mediaUrl: [mediaUrl] } : {}),
        });
        return { sent: true, sid: message.sid };
    } catch (error) {
        const { code, message } = error as { code?: number; message?: string };
        if (code === TWILIO_UNSUBSCRIBED_RECIPIENT) {
            await markPhoneOptedOut(to).catch((markError) => {
                console.error(`Failed to mark ${to} as opted out of texts:`, markError);
            });
        }
        return { sent: false, code, error: String(message ?? error) };
    }
};

// Fire-and-forget: text-only opt-in confirmation after a phone is newly set
// or changed. A failure is logged, never returned to the subscriber.
export const sendSmsConfirmation = (phone: string) => {
    void sendSms({ to: phone, body: SMS_CONFIRMATION_TEXT }).then((result) => {
        if (!result.sent && !result.skipped) {
            console.error(`Failed to send the text-alert confirmation to ${phone}: ${result.code ?? ''} ${result.error}`);
        }
    });
};
