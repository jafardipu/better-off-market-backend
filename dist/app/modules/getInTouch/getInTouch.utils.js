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
exports.sendConfirmationEmail = exports.buildConfirmationEmail = exports.CONFIRMATION_SUBJECT = exports.toSubscriptionView = exports.ensureManageToken = exports.manageUrl = exports.isManageTokenShaped = exports.newManageToken = exports.siteUrl = void 0;
const crypto_1 = __importDefault(require("crypto"));
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const mongoose_1 = require("mongoose");
const config_1 = __importDefault(require("../../config"));
const activityEmail_1 = require("../../utils/activityEmail");
const mailSender_1 = require("../../utils/mailSender");
const getInTouch_models_1 = __importDefault(require("./getInTouch.models"));
const DEFAULT_SITE_URL = 'https://betteroffmarket.com';
const siteUrl = () => { var _a; return (String((_a = config_1.default.client_Url) !== null && _a !== void 0 ? _a : '').trim() || DEFAULT_SITE_URL).replace(/\/+$/, ''); };
exports.siteUrl = siteUrl;
// 64 hex chars (256 random bits): the only credential for the manage link.
const newManageToken = () => crypto_1.default.randomBytes(32).toString('hex');
exports.newManageToken = newManageToken;
const isManageTokenShaped = (token) => typeof token === 'string' && /^[a-f0-9]{64}$/.test(token);
exports.isManageTokenShaped = isManageTokenShaped;
const manageUrl = (token) => `${(0, exports.siteUrl)()}/subscription-preferences/${encodeURIComponent(token)}`;
exports.manageUrl = manageUrl;
// Gives a subscription a token if it has none (subscribers from before tokens
// existed) and returns the stored one. Conditional, so two callers at once end
// up with the same token.
const ensureManageToken = (id, current) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    if (current)
        return current;
    yield getInTouch_models_1.default.updateOne({ _id: id, manageToken: { $exists: false } }, { $set: { manageToken: (0, exports.newManageToken)() } });
    const stored = yield getInTouch_models_1.default.collection.findOne({ _id: new mongoose_1.Types.ObjectId(String(id)) }, { projection: { manageToken: 1 } });
    return String((_a = stored === null || stored === void 0 ? void 0 : stored.manageToken) !== null && _a !== void 0 ? _a : '');
});
exports.ensureManageToken = ensureManageToken;
// The public view of a subscription (never the token).
const toSubscriptionView = (subscription) => {
    var _a, _b, _c, _d;
    return ({
        email: (_a = subscription.email) !== null && _a !== void 0 ? _a : '',
        firstName: (_b = subscription.firstName) !== null && _b !== void 0 ? _b : '',
        counties: (_c = subscription.counties) !== null && _c !== void 0 ? _c : [],
        propertyTypes: (_d = subscription.propertyTypes) !== null && _d !== void 0 ? _d : [],
    });
};
exports.toSubscriptionView = toSubscriptionView;
const confirmationTemplatePath = path_1.default.join(__dirname, '../../../../public/view/subscription_confirmed.html');
exports.CONFIRMATION_SUBJECT = "You're Subscribed to BetterOffMarket Property Alerts!";
const buildConfirmationEmail = (subscription) => {
    var _a, _b;
    // No greeting line (client request): the email opens with "You're all set!".
    const replacements = {
        counties: (0, activityEmail_1.escapeHtml)(((_a = subscription.counties) !== null && _a !== void 0 ? _a : []).join(', ')),
        propertyTypes: (0, activityEmail_1.escapeHtml)(((_b = subscription.propertyTypes) !== null && _b !== void 0 ? _b : []).join(', ')),
        manageUrl: (0, activityEmail_1.escapeHtml)((0, exports.manageUrl)(subscription.manageToken)),
        year: new Date().getFullYear().toString(),
    };
    // Replacer function, so "$" in user text is never read as a pattern.
    return Object.entries(replacements).reduce((content, [placeholder, value]) => content.replace(new RegExp(`{{${placeholder}}}`, 'g'), () => value), fs_1.default.readFileSync(confirmationTemplatePath, 'utf8'));
};
exports.buildConfirmationEmail = buildConfirmationEmail;
// Fire-and-forget: a failed email is logged, never returned to the subscriber.
const sendConfirmationEmail = (subscription) => {
    try {
        const html = (0, exports.buildConfirmationEmail)(subscription);
        void (0, mailSender_1.sendEmail)(subscription.email, exports.CONFIRMATION_SUBJECT, html).catch((error) => {
            console.error(`Failed to send subscription confirmation to ${subscription.email}:`, error);
        });
    }
    catch (error) {
        console.error(`Failed to send subscription confirmation to ${subscription.email}:`, error);
    }
};
exports.sendConfirmationEmail = sendConfirmationEmail;
