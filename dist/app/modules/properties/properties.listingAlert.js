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
exports.notifySubscribersOfNewListing = exports.buildNewListingEmail = exports.listingSpecs = void 0;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const config_1 = __importDefault(require("../../config"));
const activityEmail_1 = require("../../utils/activityEmail");
const mailSender_1 = require("../../utils/mailSender");
const getInTouch_models_1 = __importDefault(require("../getInTouch/getInTouch.models"));
const getInTouch_utils_1 = require("../getInTouch/getInTouch.utils");
// "New Property Matches Your Preferences": emailed to every area subscriber
// (GetInTouch) whose counties include the listing's county AND whose property
// types include its type, when an admin approves the listing (listings start
// Pending, so approval is when they go public). Template:
// public/view/new_property_match.html (from the website team; every value is
// HTML-escaped). Never throws; failures are logged.
const SUBJECT = 'New Property Matches Your Preferences';
const templatePath = path_1.default.join(__dirname, '../../../../public/view/new_property_match.html');
const text = (value) => String(value !== null && value !== void 0 ? value : '').trim();
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// "Hamilton" also matches a saved "hamilton" or "Hamilton County".
const countyPattern = (county) => {
    const base = county.replace(/\s+county$/i, '').trim();
    return new RegExp(`^\\s*${escapeRegex(base)}(\\s+county)?\\s*$`, 'i');
};
const exactPattern = (value) => new RegExp(`^\\s*${escapeRegex(value)}\\s*$`, 'i');
// "$245,000"
const usd = (amount) => {
    if (amount === null || amount === undefined || amount === '')
        return '';
    const value = Number(amount);
    if (!Number.isFinite(value))
        return '';
    return value.toLocaleString('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 0,
    });
};
// "1,450" for numeric strings/numbers; other text as typed.
const grouped = (value) => {
    const raw = text(value).replace(/,/g, '');
    if (!/^-?\d+(\.\d+)?$/.test(raw))
        return text(value);
    return Number(raw).toLocaleString('en-US', { maximumFractionDigits: 2 });
};
// Same specs, order and "first 3 non-empty" rule as the website's property
// card (handlePropertiesSpecifications in the website repo).
const listingSpecs = (propertyType, specs = {}) => {
    const baths = (Number(specs.fullBaths) || 0) + (Number(specs.halfBaths) || 0);
    const rent = usd(specs.totalRent);
    const lines = (() => {
        switch (propertyType) {
            case 'Residential':
                return [
                    [specs.bedrooms, 'Beds'],
                    [baths || '', baths === 1 ? 'Bath' : 'Baths'],
                    [grouped(specs.sqFootage), 'Sq Ft'],
                    [specs.yearBuilt, ''],
                ];
            case 'Multi-Family':
                return [
                    [specs.totalUnits, 'Units'],
                    [rent, 'Rent'],
                    [specs.lotSize, 'Acres'],
                    [specs.yearBuilt, ''],
                ];
            case 'Commercial':
                return [
                    [specs.totalBuildings, 'Buildings'],
                    [specs.totalUnits, 'Units'],
                    [grouped(specs.totalSqFootage), 'Sq Ft'],
                    [specs.yearBuilt, ''],
                ];
            default: // Land
                return [
                    [specs.lotSize, 'Acres'],
                    [specs.totalParcels, 'Parcels'],
                ];
        }
    })();
    return lines
        .filter(([value]) => Boolean(text(value)) && text(value) !== '0')
        .slice(0, 3)
        .map(([value, suffix]) => [text(value), suffix].filter(Boolean).join(' '));
};
exports.listingSpecs = listingSpecs;
// "8557 Fleetwood Dr, Cincinnati, OH 45249", each part trimmed.
const listingAddress = (property) => {
    const stateZip = [text(property.state), text(property.zipCode)].filter(Boolean).join(' ');
    return [text(property.streetAddress), text(property.city), stateZip].filter(Boolean).join(', ');
};
// "Hamilton County" for the sentence (counties are stored as "Hamilton").
const countyLabel = (county) => (/\bcounty$/i.test(county) ? county : `${county} County`);
// photos[0] as an absolute public URL.
const photoUrl = (photo) => {
    var _a;
    const url = text(photo);
    if (!url || /^https?:\/\//i.test(url))
        return url;
    const base = text((_a = config_1.default.aws) === null || _a === void 0 ? void 0 : _a.s3BaseUrl).replace(/\/+$/, '');
    return base ? `${base}/${url.replace(/^\/+/, '')}` : url;
};
const buildNewListingEmail = (property) => {
    var _a;
    const listingUrl = `${(0, getInTouch_utils_1.siteUrl)()}/properties-list/${String(property._id)}`;
    const price = usd(property.listingPrice);
    const oldPrice = usd(property.oldListingPrice);
    const arv = usd(property.arv);
    const replacements = {
        propertyType: (0, activityEmail_1.escapeHtml)(text(property.propertyType)),
        county: (0, activityEmail_1.escapeHtml)(countyLabel(text(property.county))),
        listingUrl: (0, activityEmail_1.escapeHtml)(listingUrl),
        photoUrl: (0, activityEmail_1.escapeHtml)(photoUrl((_a = property.photos) === null || _a === void 0 ? void 0 : _a[0])),
        status: (0, activityEmail_1.escapeHtml)(text(property.status)),
        price: (0, activityEmail_1.escapeHtml)(price),
        oldPriceBlock: oldPrice && oldPrice !== price
            ? `<span style="font-size:15px;font-weight:normal;color:#8b8b8b;text-decoration:line-through;">${(0, activityEmail_1.escapeHtml)(oldPrice)}</span>`
            : '',
        arvBlock: arv
            ? `<span style="font-size:14px;font-weight:normal;color:#5c433a;">(ARV: ${(0, activityEmail_1.escapeHtml)(arv)})</span>`
            : '',
        address: (0, activityEmail_1.escapeHtml)(listingAddress(property)),
        specsLine: (0, exports.listingSpecs)(text(property.propertyType), property.specifications)
            .map(activityEmail_1.escapeHtml)
            .join(' &nbsp;·&nbsp; '),
    };
    // {{manageUrl}} is left in place: it differs per subscriber (filled in by
    // notifySubscribersOfNewListing).
    // Replacer function, so "$" in prices is never read as a pattern.
    const html = Object.entries(replacements).reduce((content, [placeholder, value]) => content.replace(new RegExp(`{{${placeholder}}}`, 'g'), () => value), fs_1.default.readFileSync(templatePath, 'utf8'));
    return { subject: SUBJECT, html };
};
exports.buildNewListingEmail = buildNewListingEmail;
const notifySubscribersOfNewListing = (property) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const county = text(property.county);
        const propertyType = text(property.propertyType);
        if (!county || !propertyType)
            return;
        // Active subscriptions only: the find hook hides unsubscribed rows.
        const subscribers = yield getInTouch_models_1.default.find({
            counties: countyPattern(county),
            propertyTypes: exactPattern(propertyType),
        })
            .select('email +manageToken')
            .lean();
        // One email per address, even if older rows differ only in letter case.
        const byEmail = new Map();
        subscribers.forEach((subscriber) => {
            const email = text(subscriber.email).toLowerCase();
            if (email && !byEmail.has(email))
                byEmail.set(email, subscriber);
        });
        if (!byEmail.size)
            return;
        const { subject, html } = (0, exports.buildNewListingEmail)(property);
        const recipients = [...byEmail.entries()];
        const results = yield Promise.allSettled(recipients.map((_a) => __awaiter(void 0, [_a], void 0, function* ([to, subscriber]) {
            // Each email carries that subscriber's own manage/unsubscribe link.
            const token = yield (0, getInTouch_utils_1.ensureManageToken)(subscriber._id, subscriber.manageToken);
            const personal = html.replace(/{{manageUrl}}/g, () => (0, activityEmail_1.escapeHtml)((0, getInTouch_utils_1.manageUrl)(token)));
            yield (0, mailSender_1.sendEmail)(to, subject, personal);
        })));
        results.forEach((result, index) => {
            if (result.status === 'rejected') {
                console.error(`Failed to send new-listing alert to ${recipients[index][0]}:`, result.reason);
            }
        });
    }
    catch (error) {
        console.error('Failed to notify subscribers about a new listing:', error);
    }
});
exports.notifySubscribersOfNewListing = notifySubscribersOfNewListing;
