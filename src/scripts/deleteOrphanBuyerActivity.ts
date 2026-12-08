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
import dns from 'dns';
import mongoose from 'mongoose';
import config from '../app/config';
import { BuyerActivity } from '../app/modules/buyerActivity/buyerActivity.models';
import { User } from '../app/modules/user/user.models';

// Same DNS servers as src/server.ts, so mongodb+srv URLs resolve the same way.
dns.setServers(['8.8.8.8', '1.1.1.1']);

const CONFIRM = process.argv.includes('--confirm');

const run = async () => {
    if (!config.database_url) {
        throw new Error('DATABASE_URL is not set in .env');
    }
    await mongoose.connect(config.database_url, { autoIndex: false });
    const activities = BuyerActivity.collection;

    const orphans = await activities
        .aggregate([
            {
                $lookup: {
                    from: User.collection.name,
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

    console.log(`Database: ${mongoose.connection.name}`);
    console.log(`Orphan BuyerActivity docs: ${orphans.length}`);
    const buyerIds = [...new Map(orphans.map(d => [String(d.buyer), d.buyer])).values()];
    console.log(`Distinct missing buyer ids: ${buyerIds.length}`);
    for (const doc of orphans) {
        console.log(
            `  ${doc._id}  buyer=${doc.buyer}  property=${doc.property}  createdAt=${
                doc.createdAt instanceof Date ? doc.createdAt.toISOString() : '-'
            }`,
        );
    }
    if (orphans.length === 0) return;

    if (!CONFIRM) {
        console.log('\nNothing deleted. Re-run with --confirm to delete these docs.');
        return;
    }

    // Re-check: skip any id that has a users doc now.
    const nowExisting = new Set(
        (await User.collection.find({ _id: { $in: buyerIds } }, { projection: { _id: 1 } }).toArray()).map(
            u => String(u._id),
        ),
    );
    const stillOrphan = orphans.filter(d => !nowExisting.has(String(d.buyer)));
    if (stillOrphan.length < orphans.length) {
        console.log(`Skipping ${orphans.length - stillOrphan.length} docs: their buyer has an account now.`);
    }
    const result = await activities.deleteMany({
        _id: { $in: stillOrphan.map(d => d._id) },
        buyer: { $nin: [...nowExisting].map(id => new mongoose.Types.ObjectId(id)) },
    });
    console.log(`\nDeleted: ${result.deletedCount}`);
};

run()
    .catch(err => {
        console.error(err);
        process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
