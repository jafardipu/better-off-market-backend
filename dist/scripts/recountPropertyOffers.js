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
// Recomputes Property.totalOffers from the Offer collection for every property,
// including soft-deleted ones. totalOffers counts the listing's offers whose
// status is not "withdrawn" and that are not deleted (rejected and accepted
// offers still count). Before the fix, withdrawing an offer left it counted.
//
//   npm run recount:property-offers                 (from the repo root, uses .env)
//   npm run recount:property-offers -- --dry-run    (prints the changes, writes nothing)
//
// Safe to re-run: only properties whose stored count differs are written, and
// updatedAt is not touched. Run it when offer traffic is quiet: an offer created
// or withdrawn while it runs can be counted against a stale total.
const dns_1 = __importDefault(require("dns"));
const mongoose_1 = __importDefault(require("mongoose"));
const config_1 = __importDefault(require("../app/config"));
const offer_models_1 = require("../app/modules/offer/offer.models");
const offer_constants_1 = require("../app/modules/offer/offer.constants");
const properties_models_1 = require("../app/modules/properties/properties.models");
// Same DNS servers as src/server.ts, so mongodb+srv URLs resolve the same way.
dns_1.default.setServers(['8.8.8.8', '1.1.1.1']);
const DRY_RUN = process.argv.includes('--dry-run');
const run = () => __awaiter(void 0, void 0, void 0, function* () {
    // A dry run only reads: no index builds, no writes.
    yield mongoose_1.default.connect(config_1.default.database_url, DRY_RUN ? { autoIndex: false } : {});
    console.log(`MongoDB connected${DRY_RUN ? ' (dry run: nothing will be written)' : ''}`);
    // Raw driver on both sides: no soft-delete hooks, so deleted listings are
    // included and the offer filter below is exactly what is counted.
    const drifted = (yield properties_models_1.Property.collection
        .aggregate([
        {
            $lookup: {
                from: offer_models_1.Offer.collection.collectionName,
                let: { propertyId: '$_id' },
                pipeline: [
                    {
                        $match: {
                            $expr: { $eq: ['$property', '$$propertyId'] },
                            status: { $ne: offer_constants_1.OFFER_STATUS.withdrawn },
                            isDeleted: { $ne: true },
                        },
                    },
                    { $count: 'n' },
                ],
                as: 'offerCount',
            },
        },
        {
            $project: {
                stored: '$totalOffers',
                actual: { $ifNull: [{ $first: '$offerCount.n' }, 0] },
            },
        },
        { $match: { $expr: { $ne: ['$stored', '$actual'] } } },
    ])
        .toArray());
    const total = yield properties_models_1.Property.collection.countDocuments();
    console.log(`Properties checked: ${total}, with a wrong totalOffers: ${drifted.length}`);
    drifted.forEach(d => { var _a; return console.log(`  ${d._id.toString()}  ${String((_a = d.stored) !== null && _a !== void 0 ? _a : 'missing')} -> ${d.actual}`); });
    if (DRY_RUN || !drifted.length) {
        if (DRY_RUN)
            console.log('Dry run: nothing written.');
        return;
    }
    const result = yield properties_models_1.Property.collection.bulkWrite(drifted.map(d => ({
        updateOne: { filter: { _id: d._id }, update: { $set: { totalOffers: d.actual } } },
    })));
    console.log(`Documents changed: ${result.modifiedCount}`);
});
run()
    .then(() => __awaiter(void 0, void 0, void 0, function* () {
    yield mongoose_1.default.disconnect();
    process.exit(0);
}))
    .catch((error) => __awaiter(void 0, void 0, void 0, function* () {
    console.error('Property offer recount failed:', error);
    yield mongoose_1.default.disconnect().catch(() => null);
    process.exit(1);
}));
