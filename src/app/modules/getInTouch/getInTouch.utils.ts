import crypto from 'crypto';
import fs from 'fs';
import httpStatus from 'http-status';
import path from 'path';
import { FilterQuery, Types } from 'mongoose';
import config from '../../config';
import AppError from '../../error/AppError';
import { US_PHONE_MESSAGE, US_PHONE_REGEX } from '../sms/sms.constants';
import { escapeHtml } from '../../utils/activityEmail';
import { sendEmail } from '../../utils/mailSender';
import { SUBSCRIBER_SEARCHABLE_FIELDS } from './getInTouch.constants';
import { IGetInTouch } from './getInTouch.interface';
import GetInTouch from './getInTouch.models';

const DEFAULT_SITE_URL = 'https://betteroffmarket.com';

export const siteUrl = () =>
    (String(config.client_Url ?? '').trim() || DEFAULT_SITE_URL).replace(/\/+$/, '');

// 64 hex chars (256 random bits): the only credential for the manage link.
export const newManageToken = () => crypto.randomBytes(32).toString('hex');

export const isManageTokenShaped = (token: unknown): token is string =>
    typeof token === 'string' && /^[a-f0-9]{64}$/.test(token);

export const manageUrl = (token: string) =>
    `${siteUrl()}/subscription-preferences/${encodeURIComponent(token)}`;

// Gives a subscription a token if it has none (subscribers from before tokens
// existed) and returns the stored one. Conditional, so two callers at once end
// up with the same token.
export const ensureManageToken = async (
    id: Types.ObjectId | string,
    current?: string | null,
): Promise<string> => {
    if (current) return current;
    await GetInTouch.updateOne(
        { _id: id, manageToken: { $exists: false } },
        { $set: { manageToken: newManageToken() } },
    );
    const stored = await GetInTouch.collection.findOne(
        { _id: new Types.ObjectId(String(id)) },
        { projection: { manageToken: 1 } },
    );
    return String(stored?.manageToken ?? '');
};

// The public view of a subscription (never the token or consent details).
export const toSubscriptionView = (subscription: {
    email?: string;
    firstName?: string;
    counties?: string[];
    propertyTypes?: string[];
    phone?: string | null;
}) => ({
    email: subscription.email ?? '',
    firstName: subscription.firstName ?? '',
    counties: subscription.counties ?? [],
    propertyTypes: subscription.propertyTypes ?? [],
    phone: subscription.phone || null,
});

// One row of the admin subscriber list: everything the subscriber entered plus
// their status. Built field by field, so the manage token and the consent IP
// can never reach the dashboard.
export const toSubscriberRow = (
    subscriber: IGetInTouch & { _id: Types.ObjectId; createdAt?: Date; updatedAt?: Date },
) => ({
    _id: subscriber._id,
    ...toSubscriptionView(subscriber),
    status: subscriber.isDeleted ? 'unsubscribed' : 'active',
    // none = no phone; stopped = replied STOP to a text; on = opted in.
    textAlerts: !subscriber.phone ? 'none' : subscriber.smsOptedOutAt ? 'stopped' : 'on',
    createdAt: subscriber.createdAt ?? null,
    updatedAt: subscriber.updatedAt ?? null,
});

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Admin search. Phones are stored as "+15135551234", so a term that looks like
// a phone ("(513) 555-1234") is matched on its digits.
export const subscriberSearchFilter = (searchTerm: string): FilterQuery<IGetInTouch> => {
    if (!searchTerm) return {};
    const regex = new RegExp(escapeRegex(searchTerm), 'i');
    const digits = searchTerm.replace(/\D/g, '');
    const looksLikePhone = digits.length >= 3 && /^[\d\s()+.-]+$/.test(searchTerm);
    return {
        $or: [
            ...SUBSCRIBER_SEARCHABLE_FIELDS.map((field) => ({ [field]: regex })),
            ...(looksLikePhone ? [{ phone: new RegExp(digits) }] : []),
        ],
    };
};

// The phone sent with a subscribe/manage request: undefined = not sent,
// null = none (null or ""), else a valid E.164 US number (trimmed). The Zod
// schema only checks the type, so the format is checked here (400 with the
// form's message).
export const readPhone = (raw: unknown): string | null | undefined => {
    if (raw === undefined) return undefined;
    if (raw === null) return null;
    if (typeof raw !== 'string') throw new AppError(httpStatus.BAD_REQUEST, US_PHONE_MESSAGE);
    const phone = raw.trim();
    if (!phone) return null;
    if (!US_PHONE_REGEX.test(phone)) throw new AppError(httpStatus.BAD_REQUEST, US_PHONE_MESSAGE);
    return phone;
};

// Saves a phone with a fresh consent record (time + IP) and clears any
// opt-out, but only when it is new for this active subscription: a different
// number, no consent yet, or opted out. Conditional, so a double submit
// writes (and texts the confirmation) once. true = saved now, so the caller
// sends the confirmation text.
export const saveSubscriberPhone = async (
    id: Types.ObjectId | string,
    phone: string,
    ip: string,
): Promise<boolean> => {
    const result = await GetInTouch.updateOne(
        {
            _id: id,
            isDeleted: false,
            $or: [{ phone: { $ne: phone } }, { smsConsentAt: null }, { smsOptedOutAt: { $ne: null } }],
        },
        {
            $set: { phone, smsConsentAt: new Date(), ...(ip ? { smsConsentIp: ip } : {}) },
            $unset: { smsOptedOutAt: 1, ...(ip ? {} : { smsConsentIp: 1 }) },
        },
        { runValidators: true },
    );
    return result.modifiedCount === 1;
};

const confirmationTemplatePath = path.join(
    __dirname,
    '../../../../public/view/subscription_confirmed.html',
);

export const CONFIRMATION_SUBJECT = "You're Subscribed to BetterOffMarket Property Alerts!";

export const buildConfirmationEmail = (subscription: {
    firstName?: string;
    counties?: string[];
    propertyTypes?: string[];
    manageToken: string;
}) => {
    // No greeting line (client request): the email opens with "You're all set!".
    const replacements: Record<string, string> = {
        counties: escapeHtml((subscription.counties ?? []).join(', ')),
        propertyTypes: escapeHtml((subscription.propertyTypes ?? []).join(', ')),
        manageUrl: escapeHtml(manageUrl(subscription.manageToken)),
        year: new Date().getFullYear().toString(),
    };

    // Replacer function, so "$" in user text is never read as a pattern.
    return Object.entries(replacements).reduce(
        (content, [placeholder, value]) =>
            content.replace(new RegExp(`{{${placeholder}}}`, 'g'), () => value),
        fs.readFileSync(confirmationTemplatePath, 'utf8'),
    );
};

// Fire-and-forget: a failed email is logged, never returned to the subscriber.
export const sendConfirmationEmail = (subscription: {
    email: string;
    firstName?: string;
    counties?: string[];
    propertyTypes?: string[];
    manageToken: string;
}) => {
    try {
        const html = buildConfirmationEmail(subscription);
        void sendEmail(subscription.email, CONFIRMATION_SUBJECT, html).catch((error) => {
            console.error(`Failed to send subscription confirmation to ${subscription.email}:`, error);
        });
    } catch (error) {
        console.error(`Failed to send subscription confirmation to ${subscription.email}:`, error);
    }
};
