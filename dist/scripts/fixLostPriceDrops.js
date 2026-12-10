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
// Price drops lost before updateProperty started recording them for every
// client (the full Edit Listing form never saved oldListingPrice).
//
// There is no price-history collection. The only record of earlier prices is
// the saved-listing price alert (Notification type
// 'saved_property_price_change', metadata { propertyId, newPrice }), which
// exists since 2026-12-06 and only for listings someone had saved while they
// were Active / Under Contract. It records the NEW price; the price before the
// first alert isn't stored anywhere.
//
//   npm run fix:lost-price-drops
//       Read-only: lists listings whose alerts show a lower current price but
//       that don't show as reduced. Changes nothing.
//   npm run fix:lost-price-drops -- --set <id>=<old price> [--set ...] --dry-run
//       Shows each listing, its alert history and what would be written.
//   npm run fix:lost-price-drops -- --set <id>=<old price> [--set ...]
//       Sets oldListingPrice (must be above the current price) and
//       priceDroppedAt, then checks the listing now matches
//       GET /properties/price-dropped.
//
// Raw collection: updatedAt isn't touched; each write is conditional on the
// listing price still being the one read.
const dns_1 = __importDefault(require("dns"));
const mongoose_1 = __importDefault(require("mongoose"));
const config_1 = __importDefault(require("../app/config"));
const properties_models_1 = require("../app/modules/properties/properties.models");
const properties_constants_1 = require("../app/modules/properties/properties.constants");
const notification_model_1 = require("../app/modules/notification/notification.model");
// Same DNS servers as src/server.ts, so mongodb+srv URLs resolve the same way.
dns_1.default.setServers(['8.8.8.8', '1.1.1.1']);
const DRY_RUN = process.argv.includes('--dry-run');
// Same value as SAVED_PROPERTY_PRICE_CHANGE in properties.priceAlert.ts, which
// isn't imported because it loads firebase-admin (needs firebase.json).
const SAVED_PROPERTY_PRICE_CHANGE = 'saved_property_price_change';
const PUBLIC_STATUSES = [properties_constants_1.STATUS.active, properties_constants_1.STATUS.under_contact];
const parseSets = () => {
    const sets = [];
    process.argv.forEach((arg, i) => {
        var _a;
        if (arg !== '--set')
            return;
        const [id, price] = String((_a = process.argv[i + 1]) !== null && _a !== void 0 ? _a : '').split('=');
        const oldPrice = Number(price);
        if (!mongoose_1.default.isValidObjectId(id) || !Number.isFinite(oldPrice) || oldPrice <= 0) {
            throw new Error(`Bad --set "${process.argv[i + 1]}": use --set <propertyId>=<old price>`);
        }
        sets.push({ id, oldPrice });
    });
    return sets;
};
// Not Array.prototype.at: tsconfig targets es6, which doesn't declare it.
const last = (items) => (items.length ? items[items.length - 1] : null);
// One point per price change: a change alerts every saver, so consecutive
// alerts with the same price are collapsed.
const priceHistory = (propertyIds) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b;
    const rows = yield notification_model_1.Notification.collection
        .aggregate([
        {
            $match: Object.assign({ type: SAVED_PROPERTY_PRICE_CHANGE }, (propertyIds ? { 'metadata.propertyId': { $in: propertyIds } } : {})),
        },
        { $sort: { createdAt: 1 } },
        {
            $group: {
                _id: {
                    propertyId: '$metadata.propertyId',
                    price: '$metadata.newPrice',
                    minute: { $dateTrunc: { date: '$createdAt', unit: 'minute' } },
                },
                at: { $first: '$createdAt' },
            },
        },
        { $sort: { at: 1 } },
    ])
        .toArray();
    const history = new Map();
    for (const row of rows) {
        const key = String(row._id.propertyId);
        const points = (_a = history.get(key)) !== null && _a !== void 0 ? _a : [];
        const price = Number(row._id.price);
        if (((_b = last(points)) === null || _b === void 0 ? void 0 : _b.price) !== price)
            points.push({ price, at: row.at });
        history.set(key, points);
    }
    return history;
});
const fmt = (n) => (n == null ? '-' : `$${Number(n).toLocaleString('en-US')}`);
const historyText = (points = []) => points.length
    ? points.map(p => `${fmt(p.price)} (${p.at.toISOString().slice(0, 10)})`).join(' -> ')
    : 'no price alerts recorded';
const isShownAsReduced = (doc) => doc.oldListingPrice != null && Number(doc.oldListingPrice) > Number(doc.listingPrice);
const reportCandidates = () => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b;
    const history = yield priceHistory();
    const ids = [...history.keys()].filter(id => mongoose_1.default.isValidObjectId(id));
    const listings = yield properties_models_1.Property.collection
        .find({ _id: { $in: ids.map(id => new mongoose_1.default.Types.ObjectId(id)) } }, { projection: { streetAddress: 1, city: 1, propertyType: 1, status: 1, isDeleted: 1, listingPrice: 1, oldListingPrice: 1 } })
        .toArray();
    console.log(`Listings with saved-listing price alerts: ${history.size}`);
    let found = 0;
    for (const doc of listings) {
        if (isShownAsReduced(doc))
            continue;
        const points = (_a = history.get(doc._id.toString())) !== null && _a !== void 0 ? _a : [];
        const current = Number(doc.listingPrice);
        // The alerts must end at the current price, and an earlier alert must
        // show a higher one; the price just before the current run is the
        // evidenced old price.
        if (((_b = last(points)) === null || _b === void 0 ? void 0 : _b.price) !== current)
            continue;
        const before = points.length >= 2 ? points[points.length - 2] : null;
        if (!before || before.price <= current)
            continue;
        found += 1;
        const droppedOn = points[points.length - 1].at.toISOString().slice(0, 10);
        console.log(`  ${doc._id}  ${doc.streetAddress}, ${doc.city}  [${doc.propertyType}, ${doc.status}${doc.isDeleted ? ', deleted' : ''}]` +
            `  now ${fmt(current)}, was ${fmt(before.price)}; dropped ${droppedOn}` +
            `  stored oldListingPrice ${fmt(doc.oldListingPrice)}\n      history: ${historyText(points)}`);
    }
    console.log(`Lowered but not shown as reduced (from alert history): ${found}`);
    console.log('Not covered: listings nobody had saved, drops before 2026-12-06, and the price before a listing\'s first alert.');
});
const applySets = (sets) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k;
    const history = yield priceHistory(sets.map(s => s.id));
    for (const { id, oldPrice } of sets) {
        const doc = yield properties_models_1.Property.collection.findOne({ _id: new mongoose_1.default.Types.ObjectId(id) });
        if (!doc) {
            console.log(`\n${id}: not found`);
            continue;
        }
        const current = Number(doc.listingPrice);
        const points = (_a = history.get(id)) !== null && _a !== void 0 ? _a : [];
        console.log(`\n${id}  ${doc.streetAddress}, ${doc.city}  [${doc.propertyType}, ${doc.status}${doc.isDeleted ? ', deleted' : ''}]`);
        console.log(`  listingPrice ${fmt(current)}, oldListingPrice ${fmt(doc.oldListingPrice)}, priceDroppedAt ${(_d = (_c = (_b = doc.priceDroppedAt) === null || _b === void 0 ? void 0 : _b.toISOString) === null || _c === void 0 ? void 0 : _c.call(_b)) !== null && _d !== void 0 ? _d : '-'}, updatedAt ${(_g = (_f = (_e = doc.updatedAt) === null || _e === void 0 ? void 0 : _e.toISOString) === null || _f === void 0 ? void 0 : _f.call(_e)) !== null && _g !== void 0 ? _g : '-'}`);
        console.log(`  price alert history: ${historyText(points)}`);
        const evidenced = points.some(p => p.price === oldPrice);
        console.log(`  ${fmt(oldPrice)} ${evidenced ? 'IS' : 'is NOT'} in the alert history${evidenced ? '' : ' (confirm it with the seller/client)'}`);
        if (!(oldPrice > current)) {
            console.log(`  SKIPPED: ${fmt(oldPrice)} is not above the current price ${fmt(current)}.`);
            continue;
        }
        // When the alerts show the drop to the current price, use that date;
        // otherwise the last edit is the best available date.
        const dropAlert = ((_h = last(points)) === null || _h === void 0 ? void 0 : _h.price) === current ? last(points) : null;
        const droppedAt = (_k = (_j = dropAlert === null || dropAlert === void 0 ? void 0 : dropAlert.at) !== null && _j !== void 0 ? _j : doc.updatedAt) !== null && _k !== void 0 ? _k : new Date();
        console.log(`  ${DRY_RUN ? 'would set' : 'setting'} oldListingPrice = ${fmt(oldPrice)}, priceDroppedAt = ${droppedAt.toISOString()}`);
        if (DRY_RUN)
            continue;
        const result = yield properties_models_1.Property.collection.updateOne({ _id: doc._id, listingPrice: doc.listingPrice }, { $set: { oldListingPrice: oldPrice, priceDroppedAt: droppedAt } });
        if (!result.modifiedCount) {
            console.log('  NOT written: the listing price changed meanwhile. Re-run to see it.');
            continue;
        }
        // Same rules as GET /properties/price-dropped.
        const listed = yield properties_models_1.Property.collection.countDocuments({
            _id: doc._id,
            isDeleted: false,
            status: { $in: PUBLIC_STATUSES },
            oldListingPrice: { $ne: null },
            $expr: { $gt: ['$oldListingPrice', '$listingPrice'] },
        });
        console.log(`  written. In GET /properties/price-dropped: ${listed ? 'yes' : `no (status ${doc.status}${doc.isDeleted ? ', deleted' : ''})`}`);
    }
});
const run = () => __awaiter(void 0, void 0, void 0, function* () {
    if (!config_1.default.database_url) {
        throw new Error('DATABASE_URL is not set in .env');
    }
    const sets = parseSets();
    const readOnly = DRY_RUN || sets.length === 0;
    yield mongoose_1.default.connect(config_1.default.database_url, readOnly ? { autoIndex: false } : {});
    console.log(`MongoDB connected (${mongoose_1.default.connection.name})${readOnly ? ' (read-only)' : ''}`);
    if (sets.length)
        yield applySets(sets);
    else
        yield reportCandidates();
});
run()
    .catch(err => {
    console.error(err);
    process.exitCode = 1;
})
    .finally(() => mongoose_1.default.disconnect());
