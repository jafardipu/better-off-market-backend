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
// Deletes BuyerActivity docs whose `buyer` has no users document (shown on
// the dashboard as "Buyer account removed"). Run the read-only report first:
//   npm run report:orphan-buyer-activity
//
//   npm run delete:orphan-buyer-activity                (prints what it WOULD delete)
//   npm run delete:orphan-buyer-activity -- --confirm   (deletes them)
//
// A soft-deleted user still has a users doc, so their activity is kept.
// Each delete is conditional on the buyer id being in the orphan list read at
// the start, and the users collection is re-checked right before deleting, so
// an account created meanwhile with that id keeps its activity.
const dns_1 = __importDefault(require("dns"));
const mongoose_1 = __importDefault(require("mongoose"));
const config_1 = __importDefault(require("../app/config"));
const buyerActivity_models_1 = require("../app/modules/buyerActivity/buyerActivity.models");
const user_models_1 = require("../app/modules/user/user.models");
// Same DNS servers as src/server.ts, so mongodb+srv URLs resolve the same way.
dns_1.default.setServers(['8.8.8.8', '1.1.1.1']);
const CONFIRM = process.argv.includes('--confirm');
const run = () => __awaiter(void 0, void 0, void 0, function* () {
    if (!config_1.default.database_url) {
        throw new Error('DATABASE_URL is not set in .env');
    }
    yield mongoose_1.default.connect(config_1.default.database_url, { autoIndex: false });
    const activities = buyerActivity_models_1.BuyerActivity.collection;
    const orphans = yield activities
        .aggregate([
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
        { $project: { _id: 1, buyer: 1, property: 1, createdAt: 1 } },
    ])
        .toArray();
    console.log(`Database: ${mongoose_1.default.connection.name}`);
    console.log(`Orphan BuyerActivity docs: ${orphans.length}`);
    const buyerIds = [...new Map(orphans.map(d => [String(d.buyer), d.buyer])).values()];
    console.log(`Distinct missing buyer ids: ${buyerIds.length}`);
    for (const doc of orphans) {
        console.log(`  ${doc._id}  buyer=${doc.buyer}  property=${doc.property}  createdAt=${doc.createdAt instanceof Date ? doc.createdAt.toISOString() : '-'}`);
    }
    if (orphans.length === 0)
        return;
    if (!CONFIRM) {
        console.log('\nNothing deleted. Re-run with --confirm to delete these docs.');
        return;
    }
    // Re-check: skip any id that has a users doc now.
    const nowExisting = new Set((yield user_models_1.User.collection.find({ _id: { $in: buyerIds } }, { projection: { _id: 1 } }).toArray()).map(u => String(u._id)));
    const stillOrphan = orphans.filter(d => !nowExisting.has(String(d.buyer)));
    if (stillOrphan.length < orphans.length) {
        console.log(`Skipping ${orphans.length - stillOrphan.length} docs: their buyer has an account now.`);
    }
    const result = yield activities.deleteMany({
        _id: { $in: stillOrphan.map(d => d._id) },
        buyer: { $nin: [...nowExisting].map(id => new mongoose_1.default.Types.ObjectId(id)) },
    });
    console.log(`\nDeleted: ${result.deletedCount}`);
});
run()
    .catch(err => {
    console.error(err);
    process.exitCode = 1;
})
    .finally(() => mongoose_1.default.disconnect());
