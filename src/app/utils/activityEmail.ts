import fs from 'fs';
import path from 'path';
import { sendEmail } from './mailSender';
import { greetingName } from './greetingName';

type ActivityEmail = {
    to?: string;
    userName?: string;
    subject: string;
    title: string;
    body: string;
    detailLabel: string;
    detailValue: string;
    actionUrl: string;
    actionLabel: string;
    // Optional listing shown above the detail row; the address is a link when `url` is set.
    property?: { address: string; url?: string };
    // Optional text link under the button.
    secondaryAction?: { url: string; label: string };
};

export const escapeHtml = (value: string) =>
    value.replace(/[&<>"']/g, (character) => {
        const entities: Record<string, string> = {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;',
        };
        return entities[character];
    });

const templatePath = path.join(__dirname, '../../../public/view/activity_notification.html');

// "Property" row for the template's {{propertyRow}}; empty without an address.
const propertyRowHtml = (property?: ActivityEmail['property']) => {
    const address = property?.address?.trim();
    if (!address) return '';
    const text = escapeHtml(address);
    const value = property?.url
        ? `<a href="${escapeHtml(property.url)}" target="_blank" style="color: #41839e; text-decoration: underline;">${text}</a>`
        : text;
    return `<tr><td class="field-label">Property</td><td class="field-value">${value}</td></tr>`;
};

// Link for the template's {{secondaryAction}}; empty when not set.
const secondaryActionHtml = (action?: ActivityEmail['secondaryAction']) => {
    if (!action?.url || !action.label) return '';
    return `<p style="text-align: center; margin-top: 16px;"><a href="${escapeHtml(action.url)}" target="_blank" style="color: #41839e; text-decoration: underline;">${escapeHtml(action.label)}</a></p>`;
};

export const sendActivityEmail = (payload: ActivityEmail) => {
    const to = payload.to?.trim();
    if (!to) return;

    try {
        const replacements: Record<string, string> = {
            userName: greetingName(payload.userName),
            title: payload.title,
            body: payload.body,
            detailLabel: payload.detailLabel,
            detailValue: payload.detailValue,
            actionUrl: payload.actionUrl,
            actionLabel: payload.actionLabel,
            year: new Date().getFullYear().toString(),
        };

        // A replacer function, so `$&` etc. in user text isn't read as a pattern.
        const html = Object.entries(replacements)
            .reduce((content, [placeholder, value]) => {
                const safeValue = placeholder === 'actionUrl' ? value : escapeHtml(value);
                return content.replace(new RegExp(`{{${placeholder}}}`, 'g'), () => safeValue);
            }, fs.readFileSync(templatePath, 'utf8'))
            // Already-escaped HTML, so it is inserted as is.
            .replace(/{{propertyRow}}/g, () => propertyRowHtml(payload.property))
            .replace(/{{secondaryAction}}/g, () => secondaryActionHtml(payload.secondaryAction));

        void sendEmail(to, payload.subject, html).catch((error) => {
            console.error(`Failed to send activity email to ${to}:`, error);
        });
    } catch (error) {
        console.error(`Failed to send activity email to ${to}:`, error);
    }
};
