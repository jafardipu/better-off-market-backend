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
// One-time cleanup: trims leading/trailing whitespace from the address fields
// of every property, including soft-deleted ones. The schema now has
// `trim: true` on these fields, so values saved from now on are already clean.
//
//   npm run trim:property-addresses                 (from the repo root, uses .env)
//   npm run trim:property-addresses -- --dry-run    (prints the counts, writes nothing)
//
// Safe to re-run: only documents with an untrimmed value match. Non-string
// values and missing fields are left as they are, and updatedAt is not touched.
const dns_1 = __importDefault(require("dns"));
const mongoose_1 = __importDefault(require("mongoose"));
const config_1 = __importDefault(require("../app/config"));
const properties_models_1 = require("../app/modules/properties/properties.models");
// Same DNS servers as src/server.ts, so mongodb+srv URLs resolve the same way.
dns_1.default.setServers(['8.8.8.8', '1.1.1.1']);
const DRY_RUN = process.argv.includes('--dry-run');
const FIELDS = ['streetAddress', 'state', 'city', 'zipCode', 'county'];
const isString = (field) => ({ $eq: [{ $type: `$${field}` }, 'string'] });
const trimmed = (field) => ({ $trim: { input: `$${field}` } });
// $and short-circuits, so $trim never sees a non-string.
const isUntrimmed = (field) => ({
    $and: [isString(field), { $ne: [trimmed(field), `$${field}`] }],
});
const isBlankAfterTrim = (field) => ({
    $and: [isString(field), { $eq: [trimmed(field), ''] }],
});
const filter = { $expr: { $or: FIELDS.map(isUntrimmed) } };
const run = () => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    // A dry run only reads: no index builds, no writes.
    yield mongoose_1.default.connect(config_1.default.database_url, DRY_RUN ? { autoIndex: false } : {});
    console.log(`MongoDB connected${DRY_RUN ? ' (dry run: nothing will be written)' : ''}`);
    // Raw driver: includes soft-deleted listings and skips Mongoose timestamps.
    const [counts] = yield properties_models_1.Property.collection
        .aggregate([
        { $match: filter },
        {
            $group: Object.assign({ _id: null, documents: { $sum: 1 } }, Object.fromEntries(FIELDS.flatMap(field => [
                [field, { $sum: { $cond: [isUntrimmed(field), 1, 0] } }],
                [`${field}Blank`, { $sum: { $cond: [isBlankAfterTrim(field), 1, 0] } }],
            ]))),
        },
    ])
        .toArray();
    console.log(`Properties with untrimmed address fields: ${(_a = counts === null || counts === void 0 ? void 0 : counts.documents) !== null && _a !== void 0 ? _a : 0}`);
    FIELDS.forEach(field => {
        var _a, _b;
        const blank = (_a = counts === null || counts === void 0 ? void 0 : counts[`${field}Blank`]) !== null && _a !== void 0 ? _a : 0;
        console.log(`  ${field.padEnd(14)} ${(_b = counts === null || counts === void 0 ? void 0 : counts[field]) !== null && _b !== void 0 ? _b : 0}${blank ? ` (${blank} only whitespace, will become empty)` : ''}`);
    });
    if (DRY_RUN || !(counts === null || counts === void 0 ? void 0 : counts.documents)) {
        if (DRY_RUN)
            console.log('Dry run: nothing written.');
        return;
    }
    // A missing field stays missing: "$field" on a missing field adds nothing.
    const result = yield properties_models_1.Property.collection.updateMany(filter, [
        {
            $set: Object.fromEntries(FIELDS.map(field => [
                field,
                { $cond: [isString(field), trimmed(field), `$${field}`] },
            ])),
        },
    ]);
    console.log(`Documents changed: ${result.modifiedCount} (matched ${result.matchedCount})`);
});
run()
    .then(() => __awaiter(void 0, void 0, void 0, function* () {
    yield mongoose_1.default.disconnect();
    process.exit(0);
}))
    .catch((error) => __awaiter(void 0, void 0, void 0, function* () {
    console.error('Property address trim failed:', error);
    yield mongoose_1.default.disconnect().catch(() => null);
    process.exit(1);
}));
