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
import dns from 'dns';
import mongoose from 'mongoose';
import config from '../app/config';
import { Offer } from '../app/modules/offer/offer.models';
import { OFFER_STATUS } from '../app/modules/offer/offer.constants';

// Same DNS servers as src/server.ts, so mongodb+srv URLs resolve the same way.
dns.setServers(['8.8.8.8', '1.1.1.1']);

const DRY_RUN = process.argv.includes('--dry-run');

type Mismatch = {
    _id: mongoose.Types.ObjectId;
    status: string;
    lastActionBy?: string;
    latestMadeBy: string;
};

const run = async () => {
    await mongoose.connect(
        config.database_url as string,
        DRY_RUN ? { autoIndex: false } : {},
    );
    console.log(`MongoDB connected${DRY_RUN ? ' (dry run: nothing will be written)' : ''}`);

    // Raw driver: no soft-delete hook, so deleted offers are excluded explicitly.
    const mismatches = (await Offer.collection
        .aggregate([
            {
                $match: {
                    isDeleted: { $ne: true },
                    status: { $in: [OFFER_STATUS.pending, OFFER_STATUS.countered] },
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
        .toArray()) as Mismatch[];

    console.log(`Open offers with a wrong lastActionBy: ${mismatches.length}`);
    mismatches.forEach((offer) =>
        console.log(
            `  ${offer._id.toString()}  ${offer.status}  ${offer.lastActionBy ?? 'missing'} -> ${offer.latestMadeBy}`,
        ),
    );

    if (DRY_RUN || !mismatches.length) {
        if (DRY_RUN) console.log('Dry run: nothing written.');
        return;
    }

    // Each write is conditional on the values read, so an offer that changed
    // meanwhile is skipped rather than overwritten.
    const result = await Offer.collection.bulkWrite(
        mismatches.map((offer) => ({
            updateOne: {
                filter: { _id: offer._id, status: offer.status, lastActionBy: offer.lastActionBy },
                update: { $set: { lastActionBy: offer.latestMadeBy } },
            },
        })),
    );
    console.log(`Offers changed: ${result.modifiedCount}`);
};

run()
    .then(async () => {
        await mongoose.disconnect();
        process.exit(0);
    })
    .catch(async (error) => {
        console.error('Offer lastActionBy repair failed:', error);
        await mongoose.disconnect().catch(() => null);
        process.exit(1);
    });
