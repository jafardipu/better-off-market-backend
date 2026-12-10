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
// One-time cleanup: some listings have the whole address in `streetAddress`
// ("123 Cedar Gate Dr, Cincinnati, OH 45249"), so city/state/ZIP show twice.
// Keeps the first comma-separated piece and every later piece that is NOT the
// listing's own city/state/ZIP, a ZIP, "<state> <zip>", a lone 2-letter state
// or the country (same rule as the website and the API's create/update check:
// src/app/modules/properties/properties.address.ts). "123 Main St, Apt 4" stays.
//
//   npm run clean:street-addresses -- --dry-run    (prints before/after, writes nothing)
//   npm run clean:street-addresses                 (writes the same changes)
//
// Includes soft-deleted listings, doesn't touch updatedAt, and each write is
// conditional on the street still being what was read, so a listing edited
// meanwhile is skipped. Safe to re-run: a cleaned street no longer matches.
const dns_1 = __importDefault(require("dns"));
const mongoose_1 = __importDefault(require("mongoose"));
const config_1 = __importDefault(require("../app/config"));
const properties_models_1 = require("../app/modules/properties/properties.models");
const properties_address_1 = require("../app/modules/properties/properties.address");
// Same DNS servers as src/server.ts, so mongodb+srv URLs resolve the same way.
dns_1.default.setServers(['8.8.8.8', '1.1.1.1']);
const DRY_RUN = process.argv.includes('--dry-run');
const run = () => __awaiter(void 0, void 0, void 0, function* () {
    if (!config_1.default.database_url) {
        throw new Error('DATABASE_URL is not set in .env');
    }
    // A dry run only reads: no index builds, no writes.
    yield mongoose_1.default.connect(config_1.default.database_url, DRY_RUN ? { autoIndex: false } : {});
    console.log(`MongoDB connected${DRY_RUN ? ' (dry run: nothing will be written)' : ''}`);
    // Only streets with a comma can hold extra pieces. Raw driver: includes
    // soft-deleted listings and skips Mongoose timestamps.
    const rows = (yield properties_models_1.Property.collection
        .find({ streetAddress: { $type: 'string', $regex: ',' } }, { projection: { streetAddress: 1, city: 1, state: 1, zipCode: 1, isDeleted: 1 } })
        .toArray());
    const changes = rows
        .map((row) => ({ row, cleaned: (0, properties_address_1.cleanStreetAddress)(row.streetAddress, row) }))
        .filter(({ row, cleaned }) => cleaned && cleaned !== row.streetAddress);
    console.log(`Listings with a comma in the street: ${rows.length}, to change: ${changes.length}`);
    changes.forEach(({ row, cleaned }) => {
        var _a, _b, _c;
        console.log(`\n  ${row._id.toString()}${row.isDeleted ? ' (deleted)' : ''}  city="${(_a = row.city) !== null && _a !== void 0 ? _a : ''}" state="${(_b = row.state) !== null && _b !== void 0 ? _b : ''}" zip="${(_c = row.zipCode) !== null && _c !== void 0 ? _c : ''}"` +
            `\n    before: "${row.streetAddress}"` +
            `\n    after:  "${cleaned}"`);
    });
    if (DRY_RUN || !changes.length) {
        if (DRY_RUN)
            console.log('\nDry run: nothing written.');
        return;
    }
    const result = yield properties_models_1.Property.collection.bulkWrite(changes.map(({ row, cleaned }) => ({
        updateOne: {
            filter: { _id: row._id, streetAddress: row.streetAddress },
            update: { $set: { streetAddress: cleaned } },
        },
    })));
    console.log(`\nListings changed: ${result.modifiedCount} of ${changes.length}`);
});
run()
    .then(() => __awaiter(void 0, void 0, void 0, function* () {
    yield mongoose_1.default.disconnect();
    process.exit(0);
}))
    .catch((error) => __awaiter(void 0, void 0, void 0, function* () {
    console.error('Street address cleanup failed:', error);
    yield mongoose_1.default.disconnect().catch(() => null);
    process.exit(1);
}));
