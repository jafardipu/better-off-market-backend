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
/* eslint-disable no-console */
// One-time backfill of BuyerActivity from existing data.
//
//   npm run backfill:buyer-activity                 (from the repo root, uses .env)
//   node dist/scripts/backfillBuyerActivity.js      (after `npm run build`)
//   add `-- --dry-run` (npm) or `--dry-run` (node) to print the counts without writing
//
// Safe to run more than once: every write is the same $min upsert the live
// tracking uses, so earlier dates win and nothing is ever moved later or cleared.
//
// Backfilled:
//   firstSavedAt          earliest favorite per user + property. Unsaving hard-deletes
//                         the favorite, so a save removed before tracking went live is lost.
//   firstRsvpAt           earliest open-house RSVP
//   firstOfferSubmittedAt earliest offer per buyer + property (incl. withdrawn/deleted)
//   firstNegotiationAt    earliest counter-offer (offer history entry after round 1)
//   firstMessagedSellerAt earliest chat message with propertyInfo sent by a
//                         non-seller to that property's seller. Messages WITHOUT
//                         propertyInfo follow the live rule: they count on every
//                         listing of the receiver on which the sender has other
//                         activity (or an offer), using the first such message
//                         sent at or after that activity began. The automatic
//                         "I plan to attend this open house." message sent on
//                         an RSVP is skipped: it is not the buyer writing to the
//                         seller (live tracking doesn't count it either).
// Not backfilled:
//   firstViewedAt         views were only counted, never linked to users.
const dns_1 = __importDefault(require("dns"));
const mongoose_1 = __importDefault(require("mongoose"));
const config_1 = __importDefault(require("../app/config"));
const buyerActivity_models_1 = require("../app/modules/buyerActivity/buyerActivity.models");
const buyerActivity_constants_1 = require("../app/modules/buyerActivity/buyerActivity.constants");
const favorite_models_1 = __importDefault(require("../app/modules/favorite/favorite.models"));
const OpenHouseRsvp_model_1 = require("../app/modules/OpenHouseRsvp/OpenHouseRsvp.model");
const offer_models_1 = require("../app/modules/offer/offer.models");
const message_model_1 = require("../app/modules/message/message.model");
const properties_models_1 = require("../app/modules/properties/properties.models");
const user_models_1 = require("../app/modules/user/user.models");
const buyerActivity_utils_1 = require("../app/modules/buyerActivity/buyerActivity.utils");
// Same DNS servers as src/server.ts, so mongodb+srv URLs resolve the same way.
dns_1.default.setServers(['8.8.8.8', '1.1.1.1']);
const BATCH_SIZE = 500;
const DRY_RUN = process.argv.includes('--dry-run');
// The raw driver (`.collection`) is used on purpose: it skips the soft-delete
// hooks, so unsaved favorites and deleted offers still count as activity.
const groupEarliest = (idFields, at) => [
    {
        $group: {
            _id: { buyer: idFields.buyer, property: idFields.property },
            at: { $min: at },
        },
    },
    {
        $project: {
            _id: 0,
            buyer: '$_id.buyer',
            property: '$_id.property',
            at: 1,
        },
    },
];
const sources = [
    {
        field: 'firstSavedAt',
        load: () => favorite_models_1.default.collection
            .aggregate(groupEarliest({ buyer: '$user', property: '$property' }, '$createdAt'))
            .toArray(),
    },
    {
        field: 'firstRsvpAt',
        load: () => OpenHouseRsvp_model_1.OpenHouseRsvp.collection
            .aggregate(groupEarliest({ buyer: '$buyer', property: '$property' }, '$createdAt'))
            .toArray(),
    },
    {
        field: 'firstOfferSubmittedAt',
        load: () => offer_models_1.Offer.collection
            .aggregate(groupEarliest({ buyer: '$buyer', property: '$property' }, '$createdAt'))
            .toArray(),
    },
    {
        field: 'firstNegotiationAt',
        load: () => offer_models_1.Offer.collection
            .aggregate([
            { $unwind: '$history' },
            { $match: { 'history.round': { $gt: 1 } } },
            // History entries carry their own createdAt; fall back to the
            // offer's updatedAt for any entry without one.
            {
                $set: { negotiatedAt: { $ifNull: ['$history.createdAt', '$updatedAt'] } },
            },
            ...groupEarliest({ buyer: '$buyer', property: '$property' }, '$negotiatedAt'),
        ])
            .toArray(),
    },
];
// Messages need the property's seller to decide whether they count, so they
// are grouped by sender + receiver + property and filtered after the seller
// lookup.
const loadMessageRows = () => message_model_1.Message.collection
    .aggregate([
    {
        $match: {
            'propertyInfo._id': { $exists: true, $ne: null },
            text: { $ne: buyerActivity_constants_1.OPEN_HOUSE_RSVP_MESSAGE_TEXT },
        },
    },
    {
        $group: {
            _id: {
                buyer: '$senderId',
                receiver: '$receiverId',
                property: '$propertyInfo._id',
            },
            at: { $min: '$createdAt' },
        },
    },
    {
        $project: {
            _id: 0,
            buyer: '$_id.buyer',
            receiver: '$_id.receiver',
            property: '$_id.property',
            at: 1,
        },
    },
])
    .toArray();
const loadSellers = (propertyIds) => __awaiter(void 0, void 0, void 0, function* () {
    const sellers = new Map();
    for (let i = 0; i < propertyIds.length; i += BATCH_SIZE) {
        const batch = propertyIds.slice(i, i + BATCH_SIZE);
        // Raw driver: includes soft-deleted listings (the activity still happened).
        const docs = yield properties_models_1.Property.collection
            .find({ _id: { $in: batch } }, { projection: { seller: 1 } })
            .toArray();
        docs.forEach(doc => { var _a; return sellers.set(String(doc._id), (_a = doc.seller) !== null && _a !== void 0 ? _a : null); });
    }
    return sellers;
});
const isValidDate = (value) => value instanceof Date && !Number.isNaN(value.getTime());
// Messages without a listing (chat opened from Messages, a profile, or an old
// "Message Seller" link). `propertyInfo._id: null` also matches a missing field.
const NO_LISTING_MESSAGE_MATCH = {
    'propertyInfo._id': null,
    text: { $ne: buyerActivity_constants_1.OPEN_HOUSE_RSVP_MESSAGE_TEXT },
};
// Earliest message without a listing per sender + receiver.
const loadNoListingMessageGroups = () => message_model_1.Message.collection
    .aggregate([
    { $match: NO_LISTING_MESSAGE_MATCH },
    {
        $group: {
            _id: { sender: '$senderId', receiver: '$receiverId' },
            first: { $min: '$createdAt' },
        },
    },
    {
        $project: {
            _id: 0,
            sender: '$_id.sender',
            receiver: '$_id.receiver',
            first: 1,
        },
    },
])
    .toArray();
// Earliest message without a listing from sender to receiver at or after `start`
// (uses the { senderId, receiverId } index).
const firstNoListingMessageSince = (sender, receiver, start) => __awaiter(void 0, void 0, void 0, function* () {
    const [doc] = yield message_model_1.Message.collection
        .find(Object.assign(Object.assign({}, NO_LISTING_MESSAGE_MATCH), { senderId: sender, receiverId: receiver, createdAt: { $gte: start } }), { projection: { createdAt: 1 } })
        .sort({ createdAt: 1 })
        .limit(1)
        .toArray();
    return isValidDate(doc === null || doc === void 0 ? void 0 : doc.createdAt) ? doc.createdAt : null;
});
// BuyerActivity docs that already exist for these buyers (live tracking or an
// earlier run), so their activity also qualifies messages without a listing.
const loadExistingActivity = (buyerIds) => __awaiter(void 0, void 0, void 0, function* () {
    const docs = [];
    const projection = Object.fromEntries([
        ['buyer', 1],
        ['property', 1],
        ...buyerActivity_constants_1.BUYER_ACTIVITY_FIELDS.map(field => [field, 1]),
    ]);
    for (let i = 0; i < buyerIds.length; i += BATCH_SIZE) {
        const batch = buyerIds.slice(i, i + BATCH_SIZE);
        const found = yield buyerActivity_models_1.BuyerActivity.collection
            .find({ buyer: { $in: batch } }, { projection })
            .toArray();
        docs.push(...found);
    }
    return docs;
});
const run = () => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c;
    // A dry run only reads: no index builds, no writes.
    yield mongoose_1.default.connect(config_1.default.database_url, DRY_RUN ? { autoIndex: false } : {});
    console.log(`MongoDB connected${DRY_RUN ? ' (dry run: nothing will be written)' : ''}`);
    // The unique { buyer, property } index must exist before upserting.
    if (!DRY_RUN)
        yield buyerActivity_models_1.BuyerActivity.createIndexes();
    const rowsByField = [];
    for (const source of sources) {
        rowsByField.push({ field: source.field, rows: yield source.load() });
    }
    const messageRows = yield loadMessageRows();
    const noListingGroups = (yield loadNoListingMessageGroups()).filter(group => group.sender &&
        group.receiver &&
        isValidDate(group.first) &&
        String(group.sender) !== String(group.receiver));
    const noListingSenders = new Map();
    noListingGroups.forEach(group => noListingSenders.set(String(group.sender), group.sender));
    const existingActivity = yield loadExistingActivity([
        ...noListingSenders.values(),
    ]);
    const propertyIds = new Map();
    [
        ...rowsByField.flatMap(({ rows }) => rows),
        ...messageRows,
        ...existingActivity,
    ].forEach(row => {
        if (row.property)
            propertyIds.set(String(row.property), row.property);
    });
    const sellers = yield loadSellers([...propertyIds.values()]);
    const pairs = new Map();
    const stats = {};
    const addRow = (field, row, statsKey = field) => {
        var _a, _b, _c;
        stats[statsKey] = (_a = stats[statsKey]) !== null && _a !== void 0 ? _a : { found: 0, kept: 0 };
        stats[statsKey].found += 1;
        if (!row.buyer || !row.property || !isValidDate(row.at))
            return;
        const propertyKey = String(row.property);
        if (!sellers.has(propertyKey))
            return; // listing no longer exists
        const seller = (_b = sellers.get(propertyKey)) !== null && _b !== void 0 ? _b : null;
        if (seller && String(seller) === String(row.buyer))
            return; // own listing
        const key = `${String(row.buyer)}:${propertyKey}`;
        const pair = (_c = pairs.get(key)) !== null && _c !== void 0 ? _c : {
            buyer: row.buyer,
            property: row.property,
            seller,
            fields: {},
            earliest: row.at,
            latest: row.at,
        };
        const current = pair.fields[field];
        if (!current || row.at < current)
            pair.fields[field] = row.at;
        if (row.at < pair.earliest)
            pair.earliest = row.at;
        if (row.at > pair.latest)
            pair.latest = row.at;
        pairs.set(key, pair);
        stats[statsKey].kept += 1;
    };
    rowsByField.forEach(({ field, rows }) => rows.forEach(row => addRow(field, row)));
    // A message counts only when it went TO the property's seller.
    messageRows.forEach(row => {
        var _a;
        const seller = sellers.get(String(row.property));
        if (!seller || String(row.receiver) !== String(seller)) {
            stats.firstMessagedSellerAt = (_a = stats.firstMessagedSellerAt) !== null && _a !== void 0 ? _a : { found: 0, kept: 0 };
            stats.firstMessagedSellerAt.found += 1;
            return;
        }
        addRow('firstMessagedSellerAt', row);
    });
    const activityStarts = new Map();
    const noteStart = (buyer, property, at) => {
        var _a;
        const buyerKey = String(buyer);
        if (!property || !isValidDate(at) || !noListingSenders.has(buyerKey))
            return;
        const listings = (_a = activityStarts.get(buyerKey)) !== null && _a !== void 0 ? _a : new Map();
        const current = listings.get(String(property));
        if (!current || at < current.start)
            listings.set(String(property), { property, start: at });
        activityStarts.set(buyerKey, listings);
    };
    pairs.forEach(pair => noteStart(pair.buyer, pair.property, pair.earliest));
    existingActivity.forEach(doc => buyerActivity_constants_1.BUYER_ACTIVITY_FIELDS.forEach(field => noteStart(doc.buyer, doc.property, doc[field])));
    const NO_LISTING_STATS_KEY = 'firstMessagedSellerAt (no listing)';
    for (const group of noListingGroups) {
        const receiverKey = String(group.receiver);
        const listings = (_b = (_a = activityStarts.get(String(group.sender))) === null || _a === void 0 ? void 0 : _a.values()) !== null && _b !== void 0 ? _b : [];
        for (const { property, start } of listings) {
            const seller = sellers.get(String(property));
            if (!seller || String(seller) !== receiverKey)
                continue;
            const at = group.first >= start
                ? group.first
                : yield firstNoListingMessageSince(group.sender, group.receiver, start);
            if (!at) {
                // Every message to the seller came before any activity on this listing.
                stats[NO_LISTING_STATS_KEY] = (_c = stats[NO_LISTING_STATS_KEY]) !== null && _c !== void 0 ? _c : { found: 0, kept: 0 };
                stats[NO_LISTING_STATS_KEY].found += 1;
                continue;
            }
            addRow('firstMessagedSellerAt', { buyer: group.sender, property, at }, NO_LISTING_STATS_KEY);
        }
    }
    // Same rule as live tracking (isTrackableBuyer): only existing, not deleted
    // users with the regular `user` role get activity. Raw driver, so deleted
    // users are returned and then excluded by the rule.
    const buyerIds = [...new Map([...pairs.values()].map(p => [String(p.buyer), p.buyer])).values()];
    const buyerDocs = yield user_models_1.User.collection
        .find({ _id: { $in: buyerIds } }, { projection: { role: 1, isDeleted: 1 } })
        .toArray();
    const trackable = new Set(buyerDocs.filter(doc => (0, buyerActivity_utils_1.isTrackableBuyer)({ role: doc.role, isDeleted: doc.isDeleted })).map(doc => String(doc._id)));
    const skippedBuyers = buyerIds.filter(id => !trackable.has(String(id))).length;
    console.log(`Buyers skipped (no account, deleted, or not a regular user): ${skippedBuyers}`);
    // One upsert per buyer + property. $min only ever moves dates earlier.
    // createdAt/updatedAt are widened to cover the backfilled activity.
    const ops = [...pairs.values()].filter(pair => trackable.has(String(pair.buyer))).map(pair => ({
        updateOne: {
            filter: { buyer: pair.buyer, property: pair.property },
            update: {
                $min: Object.assign(Object.assign({}, pair.fields), { createdAt: pair.earliest }),
                $max: { updatedAt: pair.latest },
                $setOnInsert: { seller: pair.seller },
            },
            upsert: true,
        },
    }));
    console.log('Rows found / used per field (skipped = own listing, missing listing, or not sent to the seller):');
    Object.entries(stats).forEach(([field, { found, kept }]) => console.log(`  ${field.padEnd(36)} ${found} found, ${kept} used`));
    console.log(`Buyer + property pairs: ${ops.length}`);
    if (DRY_RUN) {
        console.log('Dry run: nothing written.');
        return;
    }
    let upserted = 0;
    let modified = 0;
    for (let i = 0; i < ops.length; i += BATCH_SIZE) {
        const batch = ops.slice(i, i + BATCH_SIZE);
        let result;
        try {
            result = yield buyerActivity_models_1.BuyerActivity.collection.bulkWrite(batch, { ordered: false });
        }
        catch (error) {
            // A live request may have created the same buyer + property between
            // our read and write. The writes are idempotent, so retry the batch once.
            if ((error === null || error === void 0 ? void 0 : error.code) !== 11000)
                throw error;
            result = yield buyerActivity_models_1.BuyerActivity.collection.bulkWrite(batch, { ordered: false });
        }
        upserted += result.upsertedCount;
        modified += result.modifiedCount;
    }
    console.log(`  created: ${upserted}`);
    console.log(`  updated: ${modified}`);
    console.log(`  already up to date: ${ops.length - upserted - modified}`);
});
run()
    .then(() => __awaiter(void 0, void 0, void 0, function* () {
    yield mongoose_1.default.disconnect();
    process.exit(0);
}))
    .catch((error) => __awaiter(void 0, void 0, void 0, function* () {
    console.error('Buyer activity backfill failed:', error);
    yield mongoose_1.default.disconnect().catch(() => null);
    process.exit(1);
}));
