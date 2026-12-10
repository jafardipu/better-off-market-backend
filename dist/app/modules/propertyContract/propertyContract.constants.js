"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.NOT_PROVIDED = exports.ADMIN_EMAIL_TIMEZONE = exports.PROPERTY_CONTRACTS_DASHBOARD_PATH = exports.PROPERTY_CONTRACT_MAX_LIMIT = exports.PROPERTY_CONTRACT_DEFAULT_LIMIT = exports.PROPERTY_CONTRACT_SORT_FIELDS = exports.PROPERTY_CONTRACT_ADMIN_ROLES = exports.TITLE_COMPANY_MAX_LENGTH = exports.BUYER_NAME_MAX_LENGTH = exports.NEEDS_REVIEW_MESSAGE = exports.CONTRACT_ALREADY_SUBMITTED_MESSAGE = exports.CERTIFICATION_REQUIRED_MESSAGE = exports.BUYER_CONTACT_SOURCE_REQUIRED_MESSAGE = exports.CONTRACT_SOURCES = exports.CONTRACT_SOURCE = exports.NEEDS_REVIEW_CONTACT_SOURCES = exports.BUYER_CONTACT_SOURCE_LABELS = exports.BUYER_CONTACT_SOURCES = exports.BUYER_CONTACT_SOURCE = exports.CONTRACT_ALLOWED_FROM_STATUSES = void 0;
const properties_constants_1 = require("../properties/properties.constants");
const user_constants_1 = require("../user/user.constants");
// Property statuses from which a seller may mark the listing Under Contract.
exports.CONTRACT_ALLOWED_FROM_STATUSES = [
    properties_constants_1.STATUS.active,
    properties_constants_1.STATUS.pending,
];
// NEW FLOW: the seller's answer to "How did the buyer first initiate contact
// with you regarding this specific property?"
exports.BUYER_CONTACT_SOURCE = {
    betteroffmarket: 'betteroffmarket',
    independent: 'independent',
    unsure: 'unsure',
};
exports.BUYER_CONTACT_SOURCES = Object.values(exports.BUYER_CONTACT_SOURCE);
// Full sentences shown to admins for each answer.
exports.BUYER_CONTACT_SOURCE_LABELS = {
    [exports.BUYER_CONTACT_SOURCE.betteroffmarket]: 'The buyer first contacted me about this property through BetterOffMarket.',
    [exports.BUYER_CONTACT_SOURCE.independent]: 'The buyer first contacted me about this property through another source, independently of BetterOffMarket.',
    [exports.BUYER_CONTACT_SOURCE.unsure]: 'I am unsure / unable to determine.',
};
// Answers that need an admin review when the buyer also has BetterOffMarket
// activity on the listing.
exports.NEEDS_REVIEW_CONTACT_SOURCES = [
    exports.BUYER_CONTACT_SOURCE.independent,
    exports.BUYER_CONTACT_SOURCE.unsure,
];
exports.CONTRACT_SOURCE = {
    offer_accepted: 'offer_accepted',
    manual: 'manual',
};
exports.CONTRACT_SOURCES = Object.values(exports.CONTRACT_SOURCE);
exports.BUYER_CONTACT_SOURCE_REQUIRED_MESSAGE = 'Please select how the buyer first contacted you';
exports.CERTIFICATION_REQUIRED_MESSAGE = 'Please confirm the certification';
exports.CONTRACT_ALREADY_SUBMITTED_MESSAGE = 'Contract details were already submitted for this offer.';
exports.NEEDS_REVIEW_MESSAGE = 'Needs review: the buyer has BetterOffMarket activity on this listing.';
exports.BUYER_NAME_MAX_LENGTH = 120;
exports.TITLE_COMPANY_MAX_LENGTH = 150;
exports.PROPERTY_CONTRACT_ADMIN_ROLES = [
    user_constants_1.USER_ROLE.admin,
    user_constants_1.USER_ROLE.sub_admin,
    user_constants_1.USER_ROLE.super_admin,
];
// Accepted `sortBy` values for GET /property-contracts → field path in the
// aggregated document.
exports.PROPERTY_CONTRACT_SORT_FIELDS = {
    createdAt: 'createdAt',
    updatedAt: 'updatedAt',
    closingDate: 'closingDate',
    buyerName: 'buyerName',
    titleCompany: 'titleCompany',
    previousStatus: 'previousStatus',
    status: 'property.status',
    listingPrice: 'property.listingPrice',
    streetAddress: 'property.streetAddress',
    city: 'property.city',
    sellerName: 'seller.name',
    // NEW FLOW: contract details from accepted offers
    certifiedAt: 'certifiedAt',
    buyerContactSource: 'buyerContactSource',
    source: 'source',
};
exports.PROPERTY_CONTRACT_DEFAULT_LIMIT = 10;
exports.PROPERTY_CONTRACT_MAX_LIMIT = 100;
// Admin dashboard route for the Property Contracts page.
exports.PROPERTY_CONTRACTS_DASHBOARD_PATH = '/property-contracts';
// Timezone used for the "submitted at" timestamp in the admin email.
exports.ADMIN_EMAIL_TIMEZONE = 'America/New_York';
exports.NOT_PROVIDED = 'Not provided';
