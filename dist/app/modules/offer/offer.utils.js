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
exports.notifyOfferAccepted = exports.buildOfferAcceptedEmail = exports.buildAcceptedTermsRows = exports.buildSellerContractDetailsNotification = exports.buildBuyerAgreementNotification = exports.formatAcceptedOfferAddress = exports.generatePropertyPdf = exports.generateOfferPdf = void 0;
const greetingName_1 = require("../../utils/greetingName");
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const pdf_lib_1 = require("pdf-lib");
const s3_1 = require("../../utils/s3");
const AppError_1 = __importDefault(require("../../error/AppError"));
const http_status_1 = __importDefault(require("http-status"));
// NEW FLOW: offer-accept notifications
const notification_utils_1 = require("../notification/notification.utils");
const mailSender_1 = require("../../utils/mailSender");
const activityEmail_1 = require("../../utils/activityEmail");
const config_1 = __importDefault(require("../../config"));
const formatCurrency = (value) => {
    const numericValue = Number(value !== null && value !== void 0 ? value : 0);
    if (!Number.isFinite(numericValue)) {
        return '$0';
    }
    return `${numericValue.toLocaleString('en-US', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
    })}`;
};
const formatPdfDate = (value) => {
    if (value === null || value === undefined || value === '') {
        return '';
    }
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed) {
            return '';
        }
        const parsed = new Date(trimmed);
        if (!Number.isNaN(parsed.getTime())) {
            return parsed.toLocaleString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
            });
        }
        return trimmed;
    }
    if (value instanceof Date) {
        return value.toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
        });
    }
    return String(value);
};
const getPropertyAddress = (property) => {
    if (!property || typeof property !== 'object') {
        return '';
    }
    const record = property;
    return [
        record.streetAddress,
        record.city,
        record.state,
        record.zipCode,
        record.county,
    ]
        .filter((value) => Boolean(value))
        .map((value) => String(value).trim())
        .join(', ');
};
const setFieldText = (form, fieldName, value) => {
    try {
        const field = form.getTextField(fieldName);
        field.setText(value == null || value === '' ? '' : String(value));
    }
    catch (_a) {
        // ignore missing field names in the template
    }
};
const setCheckedField = (form, fieldName, checked, symbolFont) => {
    if (!checked) {
        setFieldText(form, fieldName, '');
        return;
    }
    try {
        const field = form.getTextField(fieldName);
        // Use the PDF-safe ZapfDingbats check mark glyph instead of Unicode ✓,
        // because the template fonts are WinAnsi-based and reject non-encoded characters.
        field.setText('\u2713');
        field.setFontSize(12);
        if (symbolFont) {
            field.updateAppearances(symbolFont);
        }
    }
    catch (_a) {
        // ignored if the template field is absent
    }
};
const uploadGeneratedPdf = (pdfBuffer, fileName, pdfType) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const uploadedUrl = yield (0, s3_1.uploadToS3)({
            file: { buffer: pdfBuffer, mimetype: 'application/pdf' },
            fileName,
        });
        if (uploadedUrl) {
            return uploadedUrl;
        }
    }
    catch (error) {
        console.warn(`S3 upload failed for generated ${pdfType} PDF:`, error);
        throw new AppError_1.default(http_status_1.default.INTERNAL_SERVER_ERROR, `Failed to generate ${pdfType} PDF`);
    }
    return null;
});
const generateOfferPdf = (offer) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c, _d;
    try {
        const pdfPath = path_1.default.join(process.cwd(), 'offer_agreement.pdf');
        if (!fs_1.default.existsSync(pdfPath)) {
            console.error('Offer PDF template not found at:', pdfPath);
            return null;
        }
        const pdfBytes = fs_1.default.readFileSync(pdfPath);
        const pdfDoc = yield pdf_lib_1.PDFDocument.load(pdfBytes);
        const form = pdfDoc.getForm();
        const property = (_a = offer === null || offer === void 0 ? void 0 : offer.property) !== null && _a !== void 0 ? _a : {};
        const terms = (_b = offer === null || offer === void 0 ? void 0 : offer.currentTerms) !== null && _b !== void 0 ? _b : {};
        const propertyAddress = getPropertyAddress(property);
        const offerAmount = Number((_d = (_c = terms === null || terms === void 0 ? void 0 : terms.offerAmount) !== null && _c !== void 0 ? _c : property === null || property === void 0 ? void 0 : property.listingPrice) !== null && _d !== void 0 ? _d : 0);
        const commissionAmount = offerAmount * 0.02;
        setFieldText(form, 'property_address', propertyAddress);
        setFieldText(form, 'property_amount', formatCurrency(offerAmount));
        setFieldText(form, 'property_amount_with_commission', formatCurrency(commissionAmount));
        setFieldText(form, 'buyer_1_name', '');
        setFieldText(form, 'buyer_1_signature', '');
        setFieldText(form, 'buyer_1_signature_date', '');
        setFieldText(form, 'buyer_2_name', '');
        setFieldText(form, 'buyer_2_signature', '');
        setFieldText(form, 'buyer_2_signature_date', '');
        form.flatten();
        const generatedPdf = yield pdfDoc.save();
        const fileName = `offers/offer_agreement_${Date.now()}.pdf`;
        return uploadGeneratedPdf(generatedPdf, fileName, 'offer');
    }
    catch (error) {
        console.error('Error generating offer PDF:', error);
        return null;
    }
});
exports.generateOfferPdf = generateOfferPdf;
const generatePropertyPdf = (offer) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q, _r, _s, _t, _u, _v, _w, _x, _y;
    try {
        const property = (_a = offer === null || offer === void 0 ? void 0 : offer.property) !== null && _a !== void 0 ? _a : {};
        const pdfPath = path_1.default.join(process.cwd(), (property === null || property === void 0 ? void 0 : property.countyType) === 'OHIO' ? 'ohio_property_agreement.pdf' : 'kentuncky_property_agreement.pdf');
        if (!fs_1.default.existsSync(pdfPath)) {
            console.error('Property PDF template not found at:', pdfPath);
            return null;
        }
        const pdfBytes = fs_1.default.readFileSync(pdfPath);
        const pdfDoc = yield pdf_lib_1.PDFDocument.load(pdfBytes);
        const form = pdfDoc.getForm();
        const terms = (_b = offer === null || offer === void 0 ? void 0 : offer.currentTerms) !== null && _b !== void 0 ? _b : {};
        const offerAmount = Number((_c = terms === null || terms === void 0 ? void 0 : terms.offerAmount) !== null && _c !== void 0 ? _c : 0);
        const earnestMoney = Number((_d = terms === null || terms === void 0 ? void 0 : terms.earnestMoney) !== null && _d !== void 0 ? _d : 0);
        const balanceDue = Math.max(offerAmount - earnestMoney, 0);
        const symbolFont = yield pdfDoc.embedFont(pdf_lib_1.StandardFonts.ZapfDingbats);
        setFieldText(form, 'property_address', getPropertyAddress(property));
        setFieldText(form, 'parcel_id', (_e = property === null || property === void 0 ? void 0 : property.parcelIds) !== null && _e !== void 0 ? _e : '');
        setFieldText(form, 'purchase_price', formatCurrency(offerAmount));
        setFieldText(form, 'earnest_money', formatCurrency(earnestMoney));
        setFieldText(form, 'balance_due', formatCurrency(balanceDue));
        setFieldText(form, 'company_title', (_g = (_f = terms === null || terms === void 0 ? void 0 : terms.titleCompany) !== null && _f !== void 0 ? _f : property === null || property === void 0 ? void 0 : property.titleCompany) !== null && _g !== void 0 ? _g : '');
        setCheckedField(form, 'financing_check_cash', (terms === null || terms === void 0 ? void 0 : terms.financingType) === 'cash', symbolFont);
        setCheckedField(form, 'financing_check_conventional', (terms === null || terms === void 0 ? void 0 : terms.financingType) === 'conventional', symbolFont);
        setCheckedField(form, 'financing_check_hard', (terms === null || terms === void 0 ? void 0 : terms.financingType) === 'hard_money', symbolFont);
        setCheckedField(form, 'financing_check_other', (terms === null || terms === void 0 ? void 0 : terms.financingType) === 'other', symbolFont);
        setFieldText(form, 'financing_check_other_text', (terms === null || terms === void 0 ? void 0 : terms.financingType) === 'other' ? (_h = terms === null || terms === void 0 ? void 0 : terms.otherFinancingType) !== null && _h !== void 0 ? _h : '' : '');
        setFieldText(form, 'financingTerms', (_j = terms === null || terms === void 0 ? void 0 : terms.financingTerms) !== null && _j !== void 0 ? _j : '');
        setFieldText(form, 'seller_paid', Number((_k = terms === null || terms === void 0 ? void 0 : terms.sellerContribution) !== null && _k !== void 0 ? _k : 0));
        setCheckedField(form, 'inspection_waived', (terms === null || terms === void 0 ? void 0 : terms.inspectionContingency) === 'no', symbolFont);
        setCheckedField(form, 'inspection_applies', (terms === null || terms === void 0 ? void 0 : terms.inspectionContingency) === 'yes', symbolFont);
        setFieldText(form, 'inspection_days', (terms === null || terms === void 0 ? void 0 : terms.inspectionContingency) === 'yes' ? (_l = terms === null || terms === void 0 ? void 0 : terms.inspectionDays) !== null && _l !== void 0 ? _l : '' : '');
        setCheckedField(form, 'appraisal_waived', (terms === null || terms === void 0 ? void 0 : terms.appraisalContingency) === 'no', symbolFont);
        setCheckedField(form, 'appraisal_applies', (terms === null || terms === void 0 ? void 0 : terms.appraisalContingency) === 'yes', symbolFont);
        setCheckedField(form, 'not_real_estate', (terms === null || terms === void 0 ? void 0 : terms.hasAgent) === 'no', symbolFont);
        setCheckedField(form, 'real_estate', (terms === null || terms === void 0 ? void 0 : terms.hasAgent) === 'yes', symbolFont);
        setFieldText(form, 'agent_name', (terms === null || terms === void 0 ? void 0 : terms.hasAgent) === 'yes' ? (_m = terms === null || terms === void 0 ? void 0 : terms.agentName) !== null && _m !== void 0 ? _m : '' : '');
        setFieldText(form, 'brokerage_name', (terms === null || terms === void 0 ? void 0 : terms.hasAgent) === 'yes' ? (_o = terms === null || terms === void 0 ? void 0 : terms.brokerageName) !== null && _o !== void 0 ? _o : '' : '');
        setFieldText(form, 'commission', (terms === null || terms === void 0 ? void 0 : terms.hasAgent) === 'yes' ? (_p = terms === null || terms === void 0 ? void 0 : terms.commission) !== null && _p !== void 0 ? _p : '' : '');
        setCheckedField(form, 'commission_paid_buyer', (terms === null || terms === void 0 ? void 0 : terms.paidBy) === 'buyer', symbolFont);
        setCheckedField(form, 'commission_paid_seller', (terms === null || terms === void 0 ? void 0 : terms.paidBy) === 'seller', symbolFont);
        setFieldText(form, 'personal_property_included', (_q = terms === null || terms === void 0 ? void 0 : terms.personalPropertyIncluded) !== null && _q !== void 0 ? _q : '');
        setFieldText(form, 'personal_property_excluded', (_r = terms === null || terms === void 0 ? void 0 : terms.itemsToBeRemoved) !== null && _r !== void 0 ? _r : '');
        setFieldText(form, 'additional_terms', (_s = terms === null || terms === void 0 ? void 0 : terms.additionalTerms) !== null && _s !== void 0 ? _s : '');
        setFieldText(form, 'closing_date', formatPdfDate((_u = (_t = terms === null || terms === void 0 ? void 0 : terms.closingDate) !== null && _t !== void 0 ? _t : property === null || property === void 0 ? void 0 : property.closingDate) !== null && _u !== void 0 ? _u : ''));
        setCheckedField(form, 'at__closing', (terms === null || terms === void 0 ? void 0 : terms.possession) === 'at_closing', symbolFont);
        setCheckedField(form, 'post__closing', (terms === null || terms === void 0 ? void 0 : terms.possession) === 'post_closing', symbolFont);
        setFieldText(form, 'post__closing_days', (terms === null || terms === void 0 ? void 0 : terms.possession) === 'post_closing' ? (_v = terms === null || terms === void 0 ? void 0 : terms.sellerPostClosingDays) !== null && _v !== void 0 ? _v : '' : '');
        setCheckedField(form, 'not_HOA', (property === null || property === void 0 ? void 0 : property.hasHoa) === 'no', symbolFont);
        setCheckedField(form, 'HOA', (property === null || property === void 0 ? void 0 : property.hasHoa) === 'yes', symbolFont);
        setFieldText(form, 'HOA_AMOUNT', (property === null || property === void 0 ? void 0 : property.hasHoa) === 'yes' ? (_w = property === null || property === void 0 ? void 0 : property.hoaAmount) !== null && _w !== void 0 ? _w : '' : '');
        setFieldText(form, 'HOA_PAID', (property === null || property === void 0 ? void 0 : property.hasHoa) === 'yes' ? (_x = property === null || property === void 0 ? void 0 : property.hoaFrequency) !== null && _x !== void 0 ? _x : '' : '');
        setFieldText(form, 'included_in_HOA', (property === null || property === void 0 ? void 0 : property.hasHoa) === 'yes' ? (_y = property === null || property === void 0 ? void 0 : property.hoaIncludes) !== null && _y !== void 0 ? _y : '' : '');
        form.flatten();
        const generatedPdf = yield pdfDoc.save();
        const fileName = `properties/${(property === null || property === void 0 ? void 0 : property.countyType) === 'OHIO' ? 'ohio' : "kentuncky"}_property_agreement_${Date.now()}.pdf`;
        return uploadGeneratedPdf(generatedPdf, fileName, 'property');
    }
    catch (error) {
        console.error('Error generating property PDF:', error);
        return null;
    }
});
exports.generatePropertyPdf = generatePropertyPdf;
const joinPresent = (parts, separator) => parts
    .map((part) => (typeof part === 'string' ? part.trim() : ''))
    .filter(Boolean)
    .join(separator);
// "<streetAddress>, <city>, <state> <zipCode>"
const formatAcceptedOfferAddress = (property) => joinPresent([
    property === null || property === void 0 ? void 0 : property.streetAddress,
    property === null || property === void 0 ? void 0 : property.city,
    joinPresent([property === null || property === void 0 ? void 0 : property.state, property === null || property === void 0 ? void 0 : property.zipCode], ' '),
], ', ');
exports.formatAcceptedOfferAddress = formatAcceptedOfferAddress;
// Sent to the buyer on every accept, whoever clicked Accept.
const buildBuyerAgreementNotification = (offerId, property) => ({
    message: "Congratulations! You've Reached an Agreement!",
    description: [
        `Congratulations on reaching an agreement to purchase ${(0, exports.formatAcceptedOfferAddress)(property)}!`,
        'Now that both parties have agreed to the terms, the next step is to prepare and execute a formal purchase agreement outlining the agreed-upon terms and conditions.',
        'Once the agreement is signed by both parties, notify a trusted title company to begin coordinating the closing process and handling the necessary next steps.',
        'This is your first step toward closing. Congratulations again!',
    ].join('\n\n'),
    link: `/review-sent-offer?offer=${offerId}`,
});
exports.buildBuyerAgreementNotification = buildBuyerAgreementNotification;
// Sent to the seller only when the BUYER clicked Accept. When the seller
// clicks Accept, the website shows the contract-details pop-up on screen.
// Always a counter offer: offers are created only by buyers, and a buyer can
// accept only terms the seller made (lastActionBy === 'seller'), i.e. a counter.
// The link opens the contract-details pop-up, which is how the seller marks the
// listing Under Contract.
const buildSellerContractDetailsNotification = (offerId, property) => ({
    message: `Congratulations! The buyer accepted your counter offer on ${(0, exports.formatAcceptedOfferAddress)(property)}`,
    description: 'After the purchase agreement is executed, please be sure to mark the listing as Under Contract.',
    link: `/user/offers-received/${offerId}?contractDetails=1`,
});
exports.buildSellerContractDetailsNotification = buildSellerContractDetailsNotification;
// ---- Accepted-terms email (both parties, every accept) ----
// Dates are stored as calendar dates (UTC midnight), so format them in UTC.
const formatTermDate = (value) => {
    if (value === null || value === '' || typeof value === 'undefined')
        return '';
    const parsed = value instanceof Date ? value : new Date(String(value).trim());
    if (Number.isNaN(parsed.getTime()))
        return String(value).trim();
    return parsed.toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
    });
};
const hasValue = (value) => value !== null && typeof value !== 'undefined' && String(value).trim() !== '';
// "$250,000" / "$1,500.50"
const formatMoney = (value) => {
    if (!hasValue(value))
        return '';
    const amount = Number(value);
    if (!Number.isFinite(amount))
        return String(value).trim();
    const fractionDigits = Number.isInteger(amount) ? 0 : 2;
    return `$${amount.toLocaleString('en-US', {
        minimumFractionDigits: fractionDigits,
        maximumFractionDigits: fractionDigits,
    })}`;
};
const FINANCING_LABELS = {
    cash: 'Cash',
    hard_money: 'Hard Money',
    conventional: 'Conventional',
    other: 'Other',
};
const buildAcceptedTermsRows = (terms, property) => {
    var _a;
    const rows = [
        ['Purchase Price', formatMoney(terms.offerAmount)],
        ['Earnest Money', formatMoney(terms.earnestMoney)],
        [
            'Financing',
            terms.financingType === 'other' && hasValue(terms.otherFinancingType)
                ? `Other: ${terms.otherFinancingType}`
                : (_a = FINANCING_LABELS[terms.financingType]) !== null && _a !== void 0 ? _a : terms.financingType,
        ],
        ['Financing Terms', terms.financingTerms],
        [
            'Seller Contribution to Closing Costs',
            terms.closingCostOption === 'requested'
                ? hasValue(terms.sellerContribution)
                    ? formatMoney(terms.sellerContribution)
                    : 'Requested'
                : 'None',
        ],
        [
            'Inspection Contingency',
            terms.inspectionContingency === 'yes'
                ? hasValue(terms.inspectionDays)
                    ? `Yes, ${terms.inspectionDays} days`
                    : 'Yes'
                : 'Waived',
        ],
        ['Appraisal Contingency', terms.appraisalContingency === 'yes' ? 'Yes' : 'Waived'],
    ];
    if (terms.hasAgent === 'yes') {
        rows.push(["Buyer's Agent", terms.agentName || 'Yes'], ['Brokerage', terms.brokerageName], ['Commission', terms.commission], ['Commission Paid By', terms.paidBy === 'seller' ? 'Seller' : terms.paidBy === 'buyer' ? 'Buyer' : '']);
    }
    else {
        rows.push(["Buyer's Agent", 'None']);
    }
    rows.push(['Personal Property Included', terms.personalPropertyIncluded], ['Items To Be Removed', terms.itemsToBeRemoved], ['Title Company', terms.titleCompany || (property === null || property === void 0 ? void 0 : property.titleCompany)], ['Closing Date', formatTermDate(terms.closingDate || (property === null || property === void 0 ? void 0 : property.closingDate))], [
        'Possession',
        terms.possession === 'at_closing'
            ? 'At closing'
            : terms.possession === 'post_closing'
                ? hasValue(terms.sellerPostClosingDays)
                    ? `After closing (seller may stay ${terms.sellerPostClosingDays} days)`
                    : 'After closing'
                : '',
    ], ['Additional Terms', terms.additionalTerms]);
    return rows.filter(([, value]) => hasValue(value));
};
exports.buildAcceptedTermsRows = buildAcceptedTermsRows;
const renderRows = (rows) => rows
    .map(([label, value]) => `<tr><td class="field-label">${(0, activityEmail_1.escapeHtml)(label)}</td><td class="field-value">${(0, activityEmail_1.escapeHtml)(String(value).trim())}</td></tr>`)
    .join('\n');
const renderParagraphs = (paragraphs) => paragraphs.map((text) => `<p>${(0, activityEmail_1.escapeHtml)(text)}</p>`).join('\n');
const offerAcceptedTemplatePath = path_1.default.join(__dirname, '../../../../public/view/offer_accepted.html');
const buildOfferAcceptedEmail = ({ offerId, recipientRole, acceptedBy, buyer, seller, property, terms, acceptedAt, }) => {
    var _a;
    const address = (0, exports.formatAcceptedOfferAddress)(property);
    const shortAddress = joinPresent([property === null || property === void 0 ? void 0 : property.streetAddress, property === null || property === void 0 ? void 0 : property.city], ', ');
    const isBuyer = recipientRole === 'buyer';
    const recipient = isBuyer ? buyer : seller;
    const intro = [
        `Congratulations on reaching an agreement to ${isBuyer ? 'purchase' : 'sell'} ${address}!`,
        'Now that both parties have agreed to the terms, the next step is to prepare and execute a formal purchase agreement outlining the agreed-upon terms and conditions. The accepted terms are listed below for easy reference.',
    ];
    const nextSteps = [
        'Once you have a signed agreement, notify the title company so they can begin coordinating the closing process.',
        isBuyer
            ? 'This is your first step toward closing. Congratulations again!'
            : 'After the purchase agreement is executed, please be sure to mark the listing as Under Contract on BetterOffMarket.',
    ];
    const dealRows = [
        ['Property', address],
        ['Parcel ID(s)', property === null || property === void 0 ? void 0 : property.parcelIds],
        ['Buyer', buyer === null || buyer === void 0 ? void 0 : buyer.name],
        ['Seller', seller === null || seller === void 0 ? void 0 : seller.name],
        [
            'Accepted',
            `${acceptedAt.toLocaleDateString('en-US', {
                month: 'long',
                day: 'numeric',
                year: 'numeric',
                timeZone: 'America/New_York',
            })} by the ${acceptedBy}`,
        ],
    ];
    const link = isBuyer
        ? `/review-sent-offer?offer=${offerId}`
        : `/user/offers-received/${offerId}${acceptedBy === 'buyer' ? '?contractDetails=1' : ''}`;
    const title = "Congratulations! You've Reached an Agreement!";
    const replacements = {
        title: (0, activityEmail_1.escapeHtml)(title),
        userName: (0, activityEmail_1.escapeHtml)((0, greetingName_1.greetingName)(recipient === null || recipient === void 0 ? void 0 : recipient.name)),
        introHtml: renderParagraphs(intro),
        dealRows: renderRows(dealRows.filter(([, value]) => hasValue(value))),
        termsRows: renderRows((0, exports.buildAcceptedTermsRows)(terms !== null && terms !== void 0 ? terms : {}, property)),
        nextStepsHtml: renderParagraphs(nextSteps),
        actionUrl: `${config_1.default.client_Url}${link}`,
        actionLabel: 'View Accepted Offer',
        year: new Date().getFullYear().toString(),
    };
    // Replacer function, so "$" in amounts is never read as a pattern.
    const html = Object.entries(replacements).reduce((content, [placeholder, value]) => content.replace(new RegExp(`{{${placeholder}}}`, 'g'), () => value), fs_1.default.readFileSync(offerAcceptedTemplatePath, 'utf8'));
    return {
        to: ((_a = recipient === null || recipient === void 0 ? void 0 : recipient.email) === null || _a === void 0 ? void 0 : _a.trim()) || '',
        subject: shortAddress
            ? `Congratulations! You've Reached an Agreement on ${shortAddress}`
            : title,
        html,
    };
};
exports.buildOfferAcceptedEmail = buildOfferAcceptedEmail;
// Sends the accept notifications through the usual notification service
// (saved record + push), plus the accepted-terms email to both parties.
// Never throws; each failure is logged.
const notifyOfferAccepted = (_a) => __awaiter(void 0, [_a], void 0, function* ({ offerId, acceptedBy, buyer, seller, property, terms, }) {
    const sends = [];
    const acceptedAt = new Date();
    ['buyer', 'seller'].forEach((recipientRole) => {
        sends.push({
            recipient: `${recipientRole} (email)`,
            send: () => __awaiter(void 0, void 0, void 0, function* () {
                const email = (0, exports.buildOfferAcceptedEmail)({
                    offerId,
                    recipientRole,
                    acceptedBy,
                    buyer,
                    seller,
                    property,
                    terms,
                    acceptedAt,
                });
                if (!email.to)
                    return;
                yield (0, mailSender_1.sendEmail)(email.to, email.subject, email.html);
            }),
        });
    });
    if (buyer === null || buyer === void 0 ? void 0 : buyer._id) {
        sends.push({
            recipient: 'buyer',
            send: () => (0, notification_utils_1.sendNotificationMessage)(Object.assign(Object.assign({}, (0, exports.buildBuyerAgreementNotification)(offerId, property)), { userId: buyer._id.toString(), fcmToken: buyer.fcmToken })),
        });
    }
    if (acceptedBy === 'buyer' && (seller === null || seller === void 0 ? void 0 : seller._id)) {
        sends.push({
            recipient: 'seller',
            send: () => (0, notification_utils_1.sendNotificationMessage)(Object.assign(Object.assign({}, (0, exports.buildSellerContractDetailsNotification)(offerId, property)), { userId: seller._id.toString(), fcmToken: seller.fcmToken })),
        });
    }
    const results = yield Promise.allSettled(sends.map(({ send }) => send()));
    results.forEach((result, index) => {
        if (result.status === 'rejected') {
            console.error(`Offer ${offerId}: accept notification to ${sends[index].recipient} failed:`, result.reason);
        }
    });
});
exports.notifyOfferAccepted = notifyOfferAccepted;
