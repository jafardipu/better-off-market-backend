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
Object.defineProperty(exports, "__esModule", { value: true });
exports.hasAnyBuyerActivity = exports.recordBuyerMessagedSellerWithoutListing = exports.recordBuyerMessagedSeller = exports.recordBuyerActivity = exports.isTrackableBuyer = void 0;
const mongoose_1 = require("mongoose");
const properties_models_1 = require("../properties/properties.models");
const offer_models_1 = require("../offer/offer.models");
const buyerActivity_models_1 = require("./buyerActivity.models");
const buyerActivity_constants_1 = require("./buyerActivity.constants");
const user_models_1 = require("../user/user.models");
const user_constants_1 = require("../user/user.constants");
// Only a real buyer account gets activity: an existing, not deleted user with
// the regular `user` role. Admin accounts aren't buyers, and a token for a user
// id that isn't in this database (removed account, or a token from another
// environment signed with the same secret) must not create orphan rows.
// The backfill script applies the same rule (isTrackableBuyer below).
const isTrackableBuyer = (user) => Boolean(user && user.isDeleted !== true && user.role === user_constants_1.USER_ROLE.user);
exports.isTrackableBuyer = isTrackableBuyer;
// Accepts a string or an ObjectId; returns the 24-hex id, or null.
const toIdString = (value) => {
    if (!value)
        return null;
    const id = typeof value === 'string'
        ? value.trim()
        : value.toString();
    return /^[a-f\d]{24}$/i.test(id) ? id : null;
};
const isDuplicateKeyError = (error) => (error === null || error === void 0 ? void 0 : error.code) === 11000;
// Records the FIRST time a buyer did `field` on a listing.
// - Does nothing without a user, or when the user is the listing's seller.
// - $min keeps the earliest date and never moves it later; $setOnInsert sets
//   the seller only when the document is created.
// - Never throws: tracking must not fail or slow down the user's request, so
//   callers fire it with `void` and failures are only logged.
const recordBuyerActivity = (userId_1, propertyId_1, field_1, ...args_1) => __awaiter(void 0, [userId_1, propertyId_1, field_1, ...args_1], void 0, function* (userId, propertyId, field, options = {}) {
    try {
        const buyerId = toIdString(userId);
        const listingId = toIdString(propertyId);
        if (!buyerId || !listingId)
            return;
        let sellerId = toIdString(options.sellerId);
        if (!sellerId) {
            // findById goes through the soft-delete hook, so deleted listings are skipped.
            const property = yield properties_models_1.Property.findById(listingId).select('seller').lean();
            if (!property)
                return;
            sellerId = toIdString(property.seller);
        }
        if (sellerId === buyerId)
            return;
        // findById: the User model has no findOne hook, so deleted users are
        // returned too and checked here.
        const buyer = yield user_models_1.User.findById(buyerId).select('_id role isDeleted').lean();
        if (!(0, exports.isTrackableBuyer)(buyer))
            return;
        const at = options.at instanceof Date && !Number.isNaN(options.at.getTime())
            ? options.at
            : new Date();
        const filter = {
            buyer: new mongoose_1.Types.ObjectId(buyerId),
            property: new mongoose_1.Types.ObjectId(listingId),
        };
        const update = {
            $min: { [field]: at },
            $setOnInsert: { seller: sellerId ? new mongoose_1.Types.ObjectId(sellerId) : null },
        };
        try {
            yield buyerActivity_models_1.BuyerActivity.updateOne(filter, update, { upsert: true });
        }
        catch (error) {
            if (!isDuplicateKeyError(error))
                throw error;
            // A concurrent request created this buyer + property first. It exists
            // now, so the retry updates it instead of inserting.
            yield buyerActivity_models_1.BuyerActivity.updateOne(filter, update, { upsert: true });
        }
    }
    catch (error) {
        console.error(`Buyer activity ${field} not recorded (user ${String(userId)}, property ${String(propertyId)}):`, error);
    }
});
exports.recordBuyerActivity = recordBuyerActivity;
// Chat messages: records firstMessagedSellerAt for the sender only when the
// message is tied to a listing and goes from a non-seller TO that listing's
// seller. Never throws.
const recordBuyerMessagedSeller = (senderId, receiverId, propertyId) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const sender = toIdString(senderId);
        const receiver = toIdString(receiverId);
        const listingId = toIdString(propertyId);
        if (!sender || !receiver || !listingId)
            return;
        const property = yield properties_models_1.Property.findById(listingId).select('seller').lean();
        const sellerId = toIdString(property === null || property === void 0 ? void 0 : property.seller);
        if (!sellerId || receiver !== sellerId || sender === sellerId)
            return;
        yield (0, exports.recordBuyerActivity)(sender, listingId, 'firstMessagedSellerAt', {
            sellerId,
        });
    }
    catch (error) {
        console.error(`Buyer activity firstMessagedSellerAt not recorded (sender ${String(senderId)}, property ${String(propertyId)}):`, error);
    }
});
exports.recordBuyerMessagedSeller = recordBuyerMessagedSeller;
// Chat messages WITHOUT a listing (chat opened from the Messages page, the
// seller's profile, or a "Message Seller" link that didn't pass the listing):
// records firstMessagedSellerAt for the sender on every listing whose seller
// is the receiver AND on which the sender already has buyer activity or an
// offer. $min keeps the earliest time. Never throws.
const recordBuyerMessagedSellerWithoutListing = (senderId, receiverId, at) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const sender = toIdString(senderId);
        const receiver = toIdString(receiverId);
        if (!sender || !receiver || sender === receiver)
            return;
        const sentAt = at instanceof Date && !Number.isNaN(at.getTime()) ? at : new Date();
        const buyer = new mongoose_1.Types.ObjectId(sender);
        const seller = new mongoose_1.Types.ObjectId(receiver);
        const [activities, offerListings] = yield Promise.all([
            buyerActivity_models_1.BuyerActivity.find({ buyer })
                .select('property firstMessagedSellerAt')
                .lean(),
            // Raw driver: an offer counts even if it was later deleted (as in the backfill).
            offer_models_1.Offer.collection.distinct('property', { buyer, seller }),
        ]);
        // Listings that already have an earlier message need no write.
        const alreadyRecorded = new Set(activities
            .filter(activity => activity.firstMessagedSellerAt &&
            activity.firstMessagedSellerAt <= sentAt)
            .map(activity => String(activity.property)));
        const candidates = [
            ...activities.map(activity => activity.property),
            ...offerListings,
        ].filter(id => id && !alreadyRecorded.has(String(id)));
        if (!candidates.length)
            return;
        // Only listings the receiver sells (find skips deleted listings).
        const listings = yield properties_models_1.Property.find({ _id: { $in: candidates }, seller })
            .select('_id')
            .lean();
        yield Promise.all(listings.map(listing => (0, exports.recordBuyerActivity)(sender, listing._id, 'firstMessagedSellerAt', {
            sellerId: receiver,
            at: sentAt,
        })));
    }
    catch (error) {
        console.error(`Buyer activity firstMessagedSellerAt not recorded (sender ${String(senderId)}, receiver ${String(receiverId)}, no listing):`, error);
    }
});
exports.recordBuyerMessagedSellerWithoutListing = recordBuyerMessagedSellerWithoutListing;
// True if the activity record has at least one timestamp.
const hasAnyBuyerActivity = (activity) => Boolean(activity && buyerActivity_constants_1.BUYER_ACTIVITY_FIELDS.some(field => activity[field]));
exports.hasAnyBuyerActivity = hasAnyBuyerActivity;
