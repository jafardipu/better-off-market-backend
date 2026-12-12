// Text alerts for area subscribers (GetInTouch). Sent through a Twilio
// Messaging Service with Advanced Opt-Out on, so Twilio itself answers STOP,
// HELP and START and blocks texts to numbers that replied STOP.

// US numbers only, in E.164 ("+15135551234"): area code and exchange can't
// start with 0 or 1.
export const US_PHONE_REGEX = /^\+1[2-9]\d{2}[2-9]\d{6}$/;
export const US_PHONE_MESSAGE = 'Please enter a valid 10-digit US phone number';

// Sent (text only) whenever a subscriber's phone is newly set or changed.
export const SMS_CONFIRMATION_TEXT =
    "BetterOffMarket: You're signed up for new-listing text alerts. Msg frequency varies. Msg & data rates may apply. Reply HELP for help, STOP to cancel.";

// Inbound replies (whole message, any letter case). Twilio's Advanced Opt-Out
// also flags them with OptOutType=STOP/START, which is checked first.
export const OPT_OUT_KEYWORDS = ['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT'];
export const OPT_IN_KEYWORDS = ['START', 'UNSTOP', 'YES'];

// Twilio error: the recipient replied STOP to this sender.
export const TWILIO_UNSUBSCRIBED_RECIPIENT = 21610;

// Every SMS field of a subscription: removed together when the phone is removed.
export const SMS_SUBSCRIPTION_FIELDS = {
    phone: 1,
    smsConsentAt: 1,
    smsConsentIp: 1,
    smsOptedOutAt: 1,
} as const;

// New-listing alerts: texts in flight at once, and the picture limits.
// Twilio accepts up to 5 MB, but carriers shrink or drop big images, so a
// cover photo over MMS_TARGET_BYTES (or not JPEG/PNG/GIF) is sent as an
// ~800 px wide JPEG copy instead.
export const SMS_SEND_CONCURRENCY = 5;
export const MMS_TARGET_BYTES = 500 * 1024;
export const MMS_WIDTH = 800;
