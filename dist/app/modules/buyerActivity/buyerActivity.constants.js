"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OPEN_HOUSE_RSVP_MESSAGE_TEXT = exports.BUYER_ACTIVITY_MAX_LIMIT = exports.BUYER_ACTIVITY_DEFAULT_LIMIT = exports.BUYER_ACTIVITY_SEARCHABLE_FIELDS = exports.BUYER_ACTIVITY_SORT_FIELDS = exports.BUYER_ACTIVITY_ADMIN_ROLES = exports.BUYER_ACTIVITY_FIELDS = void 0;
const user_constants_1 = require("../user/user.constants");
// The "first time the buyer did X on this listing" timestamps.
exports.BUYER_ACTIVITY_FIELDS = [
    'firstViewedAt',
    'firstSavedAt',
    'firstRsvpAt',
    'firstMessagedSellerAt',
    'firstOfferSubmittedAt',
    'firstNegotiationAt',
];
exports.BUYER_ACTIVITY_ADMIN_ROLES = [
    user_constants_1.USER_ROLE.admin,
    user_constants_1.USER_ROLE.sub_admin,
    user_constants_1.USER_ROLE.super_admin,
];
// Accepted `sortBy` values for GET /buyer-activities → field path in the
// aggregated document.
exports.BUYER_ACTIVITY_SORT_FIELDS = {
    updatedAt: 'updatedAt',
    createdAt: 'createdAt',
    firstViewedAt: 'firstViewedAt',
    firstSavedAt: 'firstSavedAt',
    firstRsvpAt: 'firstRsvpAt',
    firstMessagedSellerAt: 'firstMessagedSellerAt',
    firstOfferSubmittedAt: 'firstOfferSubmittedAt',
    firstNegotiationAt: 'firstNegotiationAt',
    buyerName: 'buyer.name',
    sellerName: 'seller.name',
    streetAddress: 'property.streetAddress',
    city: 'property.city',
};
exports.BUYER_ACTIVITY_SEARCHABLE_FIELDS = [
    'buyer.name',
    'buyer.email',
    'property.streetAddress',
    'property.city',
    'property.zipCode',
    'seller.name',
    'seller.email',
];
exports.BUYER_ACTIVITY_DEFAULT_LIMIT = 10;
exports.BUYER_ACTIVITY_MAX_LIMIT = 100;
// Text of the chat message the server sends on the buyer's behalf when they
// RSVP to an open house (see increaseRSVPCount in properties.service.ts).
// It is not the buyer messaging the seller, so the backfill skips it.
exports.OPEN_HOUSE_RSVP_MESSAGE_TEXT = 'I plan to attend this open house.';
