import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Types } from 'mongoose';
import config from '../../config';
import { escapeHtml } from '../../utils/activityEmail';
import { sendEmail } from '../../utils/mailSender';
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

// The public view of a subscription (never the token).
export const toSubscriptionView = (subscription: {
    email?: string;
    firstName?: string;
    counties?: string[];
    propertyTypes?: string[];
}) => ({
    email: subscription.email ?? '',
    firstName: subscription.firstName ?? '',
    counties: subscription.counties ?? [],
    propertyTypes: subscription.propertyTypes ?? [],
});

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
    const firstName = String(subscription.firstName ?? '').trim();
    const replacements: Record<string, string> = {
        greeting: escapeHtml(firstName ? `Hi ${firstName},` : 'Hi there,'),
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
