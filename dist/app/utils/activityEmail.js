"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendActivityEmail = exports.escapeHtml = void 0;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const mailSender_1 = require("./mailSender");
const greetingName_1 = require("./greetingName");
const escapeHtml = (value) => value.replace(/[&<>"']/g, (character) => {
    const entities = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
    };
    return entities[character];
});
exports.escapeHtml = escapeHtml;
const templatePath = path_1.default.join(__dirname, '../../../public/view/activity_notification.html');
// "Property" row for the template's {{propertyRow}}; empty without an address.
const propertyRowHtml = (property) => {
    var _a;
    const address = (_a = property === null || property === void 0 ? void 0 : property.address) === null || _a === void 0 ? void 0 : _a.trim();
    if (!address)
        return '';
    const text = (0, exports.escapeHtml)(address);
    const value = (property === null || property === void 0 ? void 0 : property.url)
        ? `<a href="${(0, exports.escapeHtml)(property.url)}" target="_blank" style="color: #41839e; text-decoration: underline;">${text}</a>`
        : text;
    return `<tr><td class="field-label">Property</td><td class="field-value">${value}</td></tr>`;
};
// Link for the template's {{secondaryAction}}; empty when not set.
const secondaryActionHtml = (action) => {
    if (!(action === null || action === void 0 ? void 0 : action.url) || !action.label)
        return '';
    return `<p style="text-align: center; margin-top: 16px;"><a href="${(0, exports.escapeHtml)(action.url)}" target="_blank" style="color: #41839e; text-decoration: underline;">${(0, exports.escapeHtml)(action.label)}</a></p>`;
};
const sendActivityEmail = (payload) => {
    var _a;
    const to = (_a = payload.to) === null || _a === void 0 ? void 0 : _a.trim();
    if (!to)
        return;
    try {
        const replacements = {
            userName: (0, greetingName_1.greetingName)(payload.userName),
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
            const safeValue = placeholder === 'actionUrl' ? value : (0, exports.escapeHtml)(value);
            return content.replace(new RegExp(`{{${placeholder}}}`, 'g'), () => safeValue);
        }, fs_1.default.readFileSync(templatePath, 'utf8'))
            // Already-escaped HTML, so it is inserted as is.
            .replace(/{{propertyRow}}/g, () => propertyRowHtml(payload.property))
            .replace(/{{secondaryAction}}/g, () => secondaryActionHtml(payload.secondaryAction));
        void (0, mailSender_1.sendEmail)(to, payload.subject, html).catch((error) => {
            console.error(`Failed to send activity email to ${to}:`, error);
        });
    }
    catch (error) {
        console.error(`Failed to send activity email to ${to}:`, error);
    }
};
exports.sendActivityEmail = sendActivityEmail;
