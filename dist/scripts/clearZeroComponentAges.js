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
// One-time migration for the "Major Components" ages (roofAge, heatingAge,
// coolingAge, waterHeatingAge). Until now the web form saved a blank age as 0,
// so every 0 stored today means "not entered". From the new web frontend on,
// 0 means "New". This $unsets each of the four fields where its value is 0.
//
// RUN IT ONCE, BEFORE the new web frontend goes live. After that a stored 0 is
// a real "New", and running this again would wipe it. So a real run records a
// marker in the `migrations` collection, and a second real run refuses unless
// you pass --force.
//
//   npm run clear:zero-component-ages -- --dry-run    (prints counts + listings, writes nothing)
//   npm run clear:zero-component-ages                 (writes the same changes)
//
// Raw collection: includes soft-deleted listings and doesn't touch updatedAt.
// Each field is unset only where it is still 0 at write time.
const dns_1 = __importDefault(require("dns"));
const mongoose_1 = __importDefault(require("mongoose"));
const config_1 = __importDefault(require("../app/config"));
const properties_models_1 = require("../app/modules/properties/properties.models");
const properties_ages_1 = require("../app/modules/properties/properties.ages");
// Same DNS servers as src/server.ts, so mongodb+srv URLs resolve the same way.
dns_1.default.setServers(['8.8.8.8', '1.1.1.1']);
const DRY_RUN = process.argv.includes('--dry-run');
const FORCE = process.argv.includes('--force');
const MARKER_ID = 'clear-zero-component-ages';
const run = () => __awaiter(void 0, void 0, void 0, function* () {
    if (!config_1.default.database_url) {
        throw new Error('DATABASE_URL is not set in .env');
    }
    // A dry run only reads: no index builds, no writes.
    yield mongoose_1.default.connect(config_1.default.database_url, DRY_RUN ? { autoIndex: false } : {});
    console.log(`MongoDB connected (${mongoose_1.default.connection.name})${DRY_RUN ? ' (dry run: nothing will be written)' : ''}`);
    const markers = mongoose_1.default.connection.db.collection('migrations');
    const marker = yield markers.findOne({ _id: MARKER_ID });
    if (marker) {
        console.log(`WARNING: this migration already ran on ${marker.ranAt.toISOString()}. A 0 stored since then means "New".`);
        if (!DRY_RUN && !FORCE) {
            console.log('Refusing to run again. Pass --force only if you are sure every 0 still means "not entered".');
            return;
        }
    }
    const properties = properties_models_1.Property.collection;
    const zeroFilter = { $or: properties_ages_1.COMPONENT_AGE_FIELDS.map(field => ({ [field]: 0 })) };
    const rows = yield properties
        .find(zeroFilter, {
        projection: Object.assign({ streetAddress: 1, city: 1, isDeleted: 1 }, Object.fromEntries(properties_ages_1.COMPONENT_AGE_FIELDS.map(f => [f, 1]))),
    })
        .toArray();
    const perField = Object.fromEntries(properties_ages_1.COMPONENT_AGE_FIELDS.map(f => [f, 0]));
    for (const row of rows) {
        const fields = properties_ages_1.COMPONENT_AGE_FIELDS.filter(field => row[field] === 0);
        fields.forEach(field => (perField[field] += 1));
        console.log(`  ${row._id.toString()}  ${[row.streetAddress, row.city].filter(Boolean).join(', ') || '(no address)'}${row.isDeleted ? ' [deleted]' : ''}  unset: ${fields.join(', ')}`);
    }
    console.log(`\nProperties with at least one age of 0: ${rows.length}`);
    for (const field of properties_ages_1.COMPONENT_AGE_FIELDS) {
        console.log(`  ${field}: ${perField[field]}`);
    }
    if (DRY_RUN || !rows.length) {
        if (DRY_RUN)
            console.log('Dry run: nothing written.');
        return;
    }
    // One update per field, each only where that field is still 0.
    const result = yield properties.bulkWrite(properties_ages_1.COMPONENT_AGE_FIELDS.map(field => ({
        updateMany: { filter: { [field]: 0 }, update: { $unset: { [field]: '' } } },
    })), { ordered: false });
    console.log(`\nAge fields unset: ${result.modifiedCount} (on ${rows.length} properties)`);
    yield markers.updateOne({ _id: MARKER_ID }, { $set: { ranAt: new Date(), modified: perField } }, { upsert: true });
    console.log(`Marker saved: migrations._id = "${MARKER_ID}".`);
});
run()
    .catch(err => {
    console.error(err);
    process.exitCode = 1;
})
    .finally(() => mongoose_1.default.disconnect());
