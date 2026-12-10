"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.notifyAdminsOfPropertyContract = exports.formatCurrency = exports.formatSubmittedAt = exports.formatDateMMDDYYYY = exports.escapeRegex = exports.parseDateOnly = exports.cleanOptionalString = exports.blankToNull = exports.isObjectIdString = void 0;
const greetingName_1 = require("../../utils/greetingName");
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const config_1 = __importDefault(require("../../config"));
const mailSender_1 = require("../../utils/mailSender");
const user_models_1 = require("../user/user.models");
const properties_constants_1 = require("../properties/properties.constants");
const notification_utils_1 = require("../notification/notification.utils");
const notification_constant_1 = require("../notification/notification.constant");
// NEW FLOW: buyer activity (needs-review check)
const buyerActivity_models_1 = require("../buyerActivity/buyerActivity.models");
const buyerActivity_utils_1 = require("../buyerActivity/buyerActivity.utils");
const propertyContract_constants_1 = require("./propertyContract.constants");
// ============================== input helpers ==============================
// Strict 24-hex check; mongoose's isValid() also accepts any 12-char string.
const isObjectIdString = (value) => typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);
exports.isObjectIdString = isObjectIdString;
// Empty / whitespace-only strings count as "not provided" (null).
const blankToNull = (value) => typeof value === 'string' && value.trim() === '' ? null : value;
exports.blankToNull = blankToNull;
// Trimmed string, or null when missing, blank or not a string.
const cleanOptionalString = (value) => {
    if (typeof value !== 'string')
        return null;
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
};
exports.cleanOptionalString = cleanOptionalString;
// Parses "YYYY-MM-DD" into a Date at UTC midnight. Returns null for anything
// else, including impossible dates like 2026-02-30.
const parseDateOnly = (value) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    if (!match)
        return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month - 1 ||
        date.getUTCDate() !== day) {
        return null;
    }
    return date;
};
exports.parseDateOnly = parseDateOnly;
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
exports.escapeRegex = escapeRegex;
// ============================== formatting ==============================
const pad2 = (n) => String(n).padStart(2, '0');
// closingDate is stored as UTC midnight, so read it back in UTC.
const formatDateMMDDYYYY = (date) => `${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}-${date.getUTCFullYear()}`;
exports.formatDateMMDDYYYY = formatDateMMDDYYYY;
const formatSubmittedAt = (date) => {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: propertyContract_constants_1.ADMIN_EMAIL_TIMEZONE,
        month: '2-digit',
        day: '2-digit',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
        timeZoneName: 'short',
    }).formatToParts(date);
    const get = (type) => { var _a, _b; return (_b = (_a = parts.find(part => part.type === type)) === null || _a === void 0 ? void 0 : _a.value) !== null && _b !== void 0 ? _b : ''; };
    return `${get('month')}-${get('day')}-${get('year')} ${get('hour')}:${get('minute')} ${get('dayPeriod')} ${get('timeZoneName')}`;
};
exports.formatSubmittedAt = formatSubmittedAt;
const formatCurrency = (amount) => {
    // Number(undefined) is NaN; null needs its own check because Number(null) is 0.
    const value = Number(amount);
    if (amount === null || !Number.isFinite(value)) {
        return propertyContract_constants_1.NOT_PROVIDED;
    }
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
    }).format(value);
};
exports.formatCurrency = formatCurrency;
const orNotProvided = (value) => {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    return trimmed ? trimmed : propertyContract_constants_1.NOT_PROVIDED;
};
const escapeHtml = (value) => value.replace(/[&<>"']/g, character => {
    const entities = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
    };
    return entities[character];
});
// ============================== admin alerts ==============================
const templatePath = path_1.default.join(__dirname, '../../../../public/view/property_under_contract.html');
// NEW FLOW: from an accepted offer the property may already have been Under
// Contract, in which case its status did not change.
const statusWasUnchanged = (contract) => contract.previousStatus === properties_constants_1.STATUS.under_contact;
// Inserted into the email as raw HTML (fixed text, no user input).
const NEEDS_REVIEW_NOTICE_HTML = `<p style="margin: 16px 0 0; padding: 12px 16px; border-radius: 8px; background: #fff4e5; color: #8a4b00; font-weight: 600;">${propertyContract_constants_1.NEEDS_REVIEW_MESSAGE}</p>`;
const fullAddress = (property) => [
    property.streetAddress,
    property.city,
    [property.state, property.zipCode].filter(Boolean).join(' '),
]
    .filter(Boolean)
    .join(', ');
const sendAdminContractEmail = (admin_1, seller_1, _a, _b) => __awaiter(void 0, [admin_1, seller_1, _a, _b], void 0, function* (admin, seller, { contract, property }, { needsReview }) {
    var _c, _d, _e, _f, _g;
    const to = (_c = admin.email) === null || _c === void 0 ? void 0 : _c.trim();
    if (!to) {
        console.warn('Property contract email skipped: admin user has no email');
        return;
    }
    const contractId = (_e = (_d = contract._id) === null || _d === void 0 ? void 0 : _d.toString()) !== null && _e !== void 0 ? _e : '';
    const dashboardBase = ((_f = config_1.default.admin_dashboard_url) !== null && _f !== void 0 ? _f : '').replace(/\/+$/, '');
    const submittedAt = contract.createdAt
        ? new Date(contract.createdAt)
        : new Date();
    const unchanged = statusWasUnchanged(contract);
    const replacements = {
        title: 'Property Under Contract',
        userName: (0, greetingName_1.greetingName)(admin.name, 'Admin'),
        // NEW FLOW: wording for a property that was already Under Contract
        intro: unchanged
            ? 'A seller has submitted contract details for a property that was already Under Contract.'
            : 'A seller has marked their property as Under Contract.',
        propertyAddress: orNotProvided(fullAddress(property)),
        listingPrice: (0, exports.formatCurrency)(property.listingPrice),
        statusChange: unchanged
            ? `${properties_constants_1.STATUS.under_contact} (unchanged)`
            : `${contract.previousStatus} → ${properties_constants_1.STATUS.under_contact}`,
        sellerName: orNotProvided(seller === null || seller === void 0 ? void 0 : seller.name),
        sellerEmail: orNotProvided(seller === null || seller === void 0 ? void 0 : seller.email),
        sellerPhone: orNotProvided(seller === null || seller === void 0 ? void 0 : seller.phoneNumber),
        buyerName: orNotProvided(contract.buyerName),
        closingDate: contract.closingDate
            ? (0, exports.formatDateMMDDYYYY)(new Date(contract.closingDate))
            : propertyContract_constants_1.NOT_PROVIDED,
        titleCompany: orNotProvided(contract.titleCompany),
        submittedAt: (0, exports.formatSubmittedAt)(submittedAt),
        // NEW FLOW: contact source, certification and offer link
        buyerContactSource: contract.buyerContactSource
            ? ((_g = propertyContract_constants_1.BUYER_CONTACT_SOURCE_LABELS[contract.buyerContactSource]) !== null && _g !== void 0 ? _g : propertyContract_constants_1.NOT_PROVIDED)
            : propertyContract_constants_1.NOT_PROVIDED,
        certifiedAt: contract.certifiedAt
            ? (0, exports.formatSubmittedAt)(new Date(contract.certifiedAt))
            : propertyContract_constants_1.NOT_PROVIDED,
        fromAcceptedOffer: contract.offer ? 'Yes' : 'No',
        actionUrl: `${dashboardBase}${propertyContract_constants_1.PROPERTY_CONTRACTS_DASHBOARD_PATH}?contractId=${encodeURIComponent(contractId)}`,
        year: new Date().getFullYear().toString(),
    };
    // Every value is HTML-escaped, including actionUrl (valid inside href).
    // The replacer function stops `$` in user input being read as a pattern.
    const html = Object.entries(replacements)
        .reduce((content, [placeholder, value]) => {
        const safeValue = escapeHtml(value);
        return content.replace(new RegExp(`{{${placeholder}}}`, 'g'), () => safeValue);
    }, fs_1.default.readFileSync(templatePath, 'utf8'))
        // NEW FLOW: fixed HTML, so it is inserted unescaped.
        .replace(/{{needsReviewNotice}}/g, () => needsReview ? NEEDS_REVIEW_NOTICE_HTML : '');
    const subject = `Property Under Contract: ${[property.streetAddress, property.city]
        .filter(Boolean)
        .join(', ')}`;
    yield (0, mailSender_1.sendEmail)(to, subject, html);
});
const sendAdminContractNotification = (admin_1, seller_1, _a, _b) => __awaiter(void 0, [admin_1, seller_1, _a, _b], void 0, function* (admin, seller, { contract, property }, { needsReview }) {
    var _c, _d, _e, _f, _g;
    const contractId = (_d = (_c = contract._id) === null || _c === void 0 ? void 0 : _c.toString()) !== null && _d !== void 0 ? _d : '';
    const propertyId = (_f = (_e = property._id) === null || _e === void 0 ? void 0 : _e.toString()) !== null && _f !== void 0 ? _f : '';
    const sellerName = ((_g = seller === null || seller === void 0 ? void 0 : seller.name) === null || _g === void 0 ? void 0 : _g.trim()) || 'A seller';
    const shortAddress = [property.streetAddress, property.city]
        .filter(Boolean)
        .join(', ');
    // NEW FLOW: already-Under-Contract wording and the needs-review flag.
    const description = [
        statusWasUnchanged(contract)
            ? `Status was already ${properties_constants_1.STATUS.under_contact}.`
            : `Status changed from ${contract.previousStatus} to ${properties_constants_1.STATUS.under_contact}.`,
        needsReview ? propertyContract_constants_1.NEEDS_REVIEW_MESSAGE : '',
    ]
        .filter(Boolean)
        .join(' ');
    yield (0, notification_utils_1.sendNotificationMessage)({
        type: notification_constant_1.NOTIFICATION_TYPE.property_under_contract,
        title: 'Property under contract',
        message: `${sellerName} marked ${shortAddress} as Under Contract`,
        description,
        userId: admin._id.toString(),
        fcmToken: admin.fcmToken,
        link: `${propertyContract_constants_1.PROPERTY_CONTRACTS_DASHBOARD_PATH}?contractId=${contractId}`,
        metadata: { contractId, propertyId },
    });
});
// NEW FLOW: true when the seller answered "independent" or "unsure" AND the
// buyer has BetterOffMarket activity on this listing. Only offer-flow
// contracts have a linked buyer. A failed lookup is logged and counts as false.
const contractNeedsReview = (contract) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    if (!contract.buyer ||
        !contract.buyerContactSource ||
        !propertyContract_constants_1.NEEDS_REVIEW_CONTACT_SOURCES.includes(contract.buyerContactSource)) {
        return false;
    }
    try {
        const activity = yield buyerActivity_models_1.BuyerActivity.findOne({
            buyer: contract.buyer,
            property: contract.property,
        }).lean();
        return (0, buyerActivity_utils_1.hasAnyBuyerActivity)(activity);
    }
    catch (error) {
        console.error(`Property contract ${(_a = contract._id) === null || _a === void 0 ? void 0 : _a.toString()}: buyer activity lookup failed:`, error);
        return false;
    }
});
// Sends the admin email and the admin dashboard notification. Each failure is
// logged on its own and never thrown, so callers can fire-and-forget safely.
const notifyAdminsOfPropertyContract = (input) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const contractId = (_a = input.contract._id) === null || _a === void 0 ? void 0 : _a.toString();
    try {
        const [admin, seller] = yield Promise.all([
            user_models_1.User.GetAdminUser(),
            user_models_1.User.GetUserById(input.sellerId),
        ]);
        if (!(admin === null || admin === void 0 ? void 0 : admin._id)) {
            console.warn(`Property contract ${contractId}: no admin user found, alerts skipped`);
            return;
        }
        // NEW FLOW: needs-review check for the admin alerts.
        const extras = {
            needsReview: yield contractNeedsReview(input.contract),
        };
        const [emailResult, notificationResult] = yield Promise.allSettled([
            sendAdminContractEmail(admin, seller, input, extras),
            sendAdminContractNotification(admin, seller, input, extras),
        ]);
        if (emailResult.status === 'rejected') {
            console.error(`Property contract ${contractId}: admin email failed:`, emailResult.reason);
        }
        if (notificationResult.status === 'rejected') {
            console.error(`Property contract ${contractId}: admin notification failed:`, notificationResult.reason);
        }
    }
    catch (error) {
        console.error(`Property contract ${contractId}: admin alerts failed:`, error);
    }
});
exports.notifyAdminsOfPropertyContract = notifyAdminsOfPropertyContract;
