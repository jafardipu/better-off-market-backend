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
// Read-only report: BuyerActivity docs whose `buyer` has no users document
// (the dashboard shows these as "Buyer account removed"). Changes nothing.
//
//   npm run report:orphan-buyer-activity
//
// How to read it:
//   - Missing ids that also show up in favorites / offers / messages / chats,
//     spread over a long createdAt range → real users removed from `users`.
//   - Missing ids that show up nowhere else, mostly "firstViewedAt only" rows
//     (a view is recorded from a token alone) → JWTs signed for another
//     environment (dev/staging) accepted here because the secrets are shared.
const dns_1 = __importDefault(require("dns"));
const mongoose_1 = __importDefault(require("mongoose"));
const config_1 = __importDefault(require("../app/config"));
const buyerActivity_models_1 = require("../app/modules/buyerActivity/buyerActivity.models");
const buyerActivity_constants_1 = require("../app/modules/buyerActivity/buyerActivity.constants");
const user_models_1 = require("../app/modules/user/user.models");
const user_constants_1 = require("../app/modules/user/user.constants");
const favorite_models_1 = __importDefault(require("../app/modules/favorite/favorite.models"));
const offer_models_1 = require("../app/modules/offer/offer.models");
const message_model_1 = require("../app/modules/message/message.model");
const chat_model_1 = require("../app/modules/chat/chat.model");
// Same DNS servers as src/server.ts, so mongodb+srv URLs resolve the same way.
dns_1.default.setServers(['8.8.8.8', '1.1.1.1']);
const SAMPLE_SIZE = 10;
const ADMIN_ROLES = [user_constants_1.USER_ROLE.admin, user_constants_1.USER_ROLE.super_admin, user_constants_1.USER_ROLE.sub_admin];
// Raw collection + $lookup: soft-delete hooks don't apply, so a soft-deleted
// user still counts as existing. Only a buyer with NO users doc is an orphan.
const orphanMatchStages = () => [
    {
        $lookup: {
            from: user_models_1.User.collection.name,
            localField: 'buyer',
            foreignField: '_id',
            as: 'buyerDoc',
            pipeline: [{ $project: { _id: 1 } }],
        },
    },
    { $match: { buyerDoc: { $size: 0 } } },
];
const fieldSetLabel = (doc) => {
    const set = buyerActivity_constants_1.BUYER_ACTIVITY_FIELDS.filter(f => doc[f] instanceof Date);
    if (set.length === 0)
        return '(no activity dates)';
    if (set.length === 1 && set[0] === 'firstViewedAt')
        return 'firstViewedAt only';
    return set.join(' + ');
};
const run = () => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c, _d;
    if (!config_1.default.database_url) {
        throw new Error('DATABASE_URL is not set in .env');
    }
    yield mongoose_1.default.connect(config_1.default.database_url, { autoIndex: false });
    const activities = buyerActivity_models_1.BuyerActivity.collection;
    const total = yield activities.countDocuments({});
    const orphans = yield activities
        .aggregate([
        ...orphanMatchStages(),
        {
            $project: Object.assign({ buyer: 1, property: 1, createdAt: 1 }, Object.fromEntries(buyerActivity_constants_1.BUYER_ACTIVITY_FIELDS.map(f => [f, 1]))),
        },
    ])
        .toArray();
    console.log(`Database: ${mongoose_1.default.connection.name}`);
    console.log(`BuyerActivity docs: ${total}`);
    console.log(`  whose buyer has no users doc: ${orphans.length}`);
    if (orphans.length === 0)
        return;
    // Distinct ids + per-id listing counts.
    const byBuyer = new Map();
    let minCreated;
    let maxCreated;
    const fieldSets = new Map();
    for (const doc of orphans) {
        const key = String(doc.buyer);
        if (!byBuyer.has(key))
            byBuyer.set(key, { id: doc.buyer, listings: new Set() });
        byBuyer.get(key).listings.add(String(doc.property));
        const created = doc.createdAt instanceof Date ? doc.createdAt : undefined;
        if (created && (!minCreated || created < minCreated))
            minCreated = created;
        if (created && (!maxCreated || created > maxCreated))
            maxCreated = created;
        const label = fieldSetLabel(doc);
        fieldSets.set(label, ((_a = fieldSets.get(label)) !== null && _a !== void 0 ? _a : 0) + 1);
    }
    console.log(`  distinct missing buyer ids: ${byBuyer.size}`);
    console.log(`  createdAt min: ${(_b = minCreated === null || minCreated === void 0 ? void 0 : minCreated.toISOString()) !== null && _b !== void 0 ? _b : '-'}`);
    console.log(`  createdAt max: ${(_c = maxCreated === null || maxCreated === void 0 ? void 0 : maxCreated.toISOString()) !== null && _c !== void 0 ? _c : '-'}`);
    console.log('\nOrphan docs per field set:');
    const viewOnly = (_d = fieldSets.get('firstViewedAt only')) !== null && _d !== void 0 ? _d : 0;
    console.log(`  firstViewedAt only: ${viewOnly}`);
    for (const field of buyerActivity_constants_1.BUYER_ACTIVITY_FIELDS.filter(f => f !== 'firstViewedAt')) {
        const n = orphans.filter(doc => doc[field] instanceof Date).length;
        console.log(`  has ${field}: ${n}`);
    }
    console.log('  exact combinations:');
    for (const [label, n] of [...fieldSets].sort((a, b) => b[1] - a[1])) {
        console.log(`    ${label}: ${n}`);
    }
    // Where else do the missing ids appear? (all of them, then a sample)
    const allIds = [...byBuyer.values()].map(b => b.id);
    const missingKeys = new Set(byBuyer.keys());
    // distinct() on an array field (chats.participants) returns every element
    // of the matching docs, so keep only the missing ids.
    const idsIn = (coll, field) => __awaiter(void 0, void 0, void 0, function* () {
        return new Set((yield coll.distinct(field, { [field]: { $in: allIds } }))
            .map(id => String(id))
            .filter(id => missingKeys.has(id)));
    });
    const [inFavorites, inOffers, inMessages, inChats] = yield Promise.all([
        idsIn(favorite_models_1.default.collection, 'user'),
        idsIn(offer_models_1.Offer.collection, 'buyer'),
        idsIn(message_model_1.Message.collection, 'senderId'),
        idsIn(chat_model_1.Chat.collection, 'participants'),
    ]);
    const anywhere = allIds.filter(id => {
        const k = String(id);
        return inFavorites.has(k) || inOffers.has(k) || inMessages.has(k) || inChats.has(k);
    }).length;
    console.log('\nMissing ids that also appear in:');
    console.log(`  favorites.user: ${inFavorites.size}`);
    console.log(`  offers.buyer: ${inOffers.size}`);
    console.log(`  messages.senderId: ${inMessages.size}`);
    console.log(`  chats.participants: ${inChats.size}`);
    console.log(`  any of these: ${anywhere} of ${allIds.length}`);
    const sample = [...byBuyer.entries()]
        .sort((a, b) => b[1].listings.size - a[1].listings.size)
        .slice(0, SAMPLE_SIZE);
    console.log(`\nSample (up to ${SAMPLE_SIZE} ids, most listings first):`);
    for (const [key, { listings }] of sample) {
        const flag = (s) => (s.has(key) ? 'yes' : 'no');
        console.log(`  ${key}  listings=${listings.size}  favorites=${flag(inFavorites)}  offers=${flag(inOffers)}  messages=${flag(inMessages)}  chats=${flag(inChats)}`);
    }
    const adminIds = new Set((yield user_models_1.User.collection
        .find({ role: { $in: ADMIN_ROLES } }, { projection: { _id: 1 } })
        .toArray()).map(u => String(u._id)));
    // An admin who still has a users doc can't be an orphan (the $lookup finds
    // them), so this is 0 unless the ids came from elsewhere; kept as a check.
    const adminMatches = allIds.filter(id => adminIds.has(String(id)));
    console.log(`\nMissing ids equal to an admin's _id (admin/super_admin/sub_admin): ${adminMatches.length}` +
        (adminMatches.length ? ` (${adminMatches.join(', ')})` : ''));
});
run()
    .catch(err => {
    console.error(err);
    process.exitCode = 1;
})
    .finally(() => mongoose_1.default.disconnect());
