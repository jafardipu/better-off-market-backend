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
// One-time repair: sets lastActionBy on open offers (pending / countered) to
// the madeBy of the latest history entry, which is who made the terms now on
// the table. A wrong lastActionBy blocks the party whose turn it is (e.g. "Waiting
// for the other party to respond before you can counter again").
//
//   npm run fix:offer-last-action-by                 (from the repo root, uses .env)
//   npm run fix:offer-last-action-by -- --dry-run    (lists the offers, writes nothing)
//
// Safe to re-run: only offers where the two differ are written. Closed offers
// (accepted / rejected / withdrawn) and offers without history are left alone,
// and updatedAt is not touched.
const dns_1 = __importDefault(require("dns"));
const mongoose_1 = __importDefault(require("mongoose"));
const config_1 = __importDefault(require("../app/config"));
const offer_models_1 = require("../app/modules/offer/offer.models");
const offer_constants_1 = require("../app/modules/offer/offer.constants");
// Same DNS servers as src/server.ts, so mongodb+srv URLs resolve the same way.
dns_1.default.setServers(['8.8.8.8', '1.1.1.1']);
const DRY_RUN = process.argv.includes('--dry-run');
const run = () => __awaiter(void 0, void 0, void 0, function* () {
    yield mongoose_1.default.connect(config_1.default.database_url, DRY_RUN ? { autoIndex: false } : {});
    console.log(`MongoDB connected${DRY_RUN ? ' (dry run: nothing will be written)' : ''}`);
    // Raw driver: no soft-delete hook, so deleted offers are excluded explicitly.
    const mismatches = (yield offer_models_1.Offer.collection
        .aggregate([
        {
            $match: {
                isDeleted: { $ne: true },
                status: { $in: [offer_constants_1.OFFER_STATUS.pending, offer_constants_1.OFFER_STATUS.countered] },
                'history.0': { $exists: true },
            },
        },
        {
            $project: {
                status: 1,
                lastActionBy: 1,
                latestMadeBy: { $arrayElemAt: ['$history.madeBy', -1] },
            },
        },
        {
            $match: {
                latestMadeBy: { $in: ['buyer', 'seller'] },
                $expr: { $ne: ['$lastActionBy', '$latestMadeBy'] },
            },
        },
    ])
        .toArray());
    console.log(`Open offers with a wrong lastActionBy: ${mismatches.length}`);
    mismatches.forEach((offer) => {
        var _a;
        return console.log(`  ${offer._id.toString()}  ${offer.status}  ${(_a = offer.lastActionBy) !== null && _a !== void 0 ? _a : 'missing'} -> ${offer.latestMadeBy}`);
    });
    if (DRY_RUN || !mismatches.length) {
        if (DRY_RUN)
            console.log('Dry run: nothing written.');
        return;
    }
    // Each write is conditional on the values read, so an offer that changed
    // meanwhile is skipped rather than overwritten.
    const result = yield offer_models_1.Offer.collection.bulkWrite(mismatches.map((offer) => ({
        updateOne: {
            filter: { _id: offer._id, status: offer.status, lastActionBy: offer.lastActionBy },
            update: { $set: { lastActionBy: offer.latestMadeBy } },
        },
    })));
    console.log(`Offers changed: ${result.modifiedCount}`);
});
run()
    .then(() => __awaiter(void 0, void 0, void 0, function* () {
    yield mongoose_1.default.disconnect();
    process.exit(0);
}))
    .catch((error) => __awaiter(void 0, void 0, void 0, function* () {
    console.error('Offer lastActionBy repair failed:', error);
    yield mongoose_1.default.disconnect().catch(() => null);
    process.exit(1);
}));
