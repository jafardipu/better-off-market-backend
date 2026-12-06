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
import dns from 'dns';
import mongoose from 'mongoose';
import config from '../app/config';
import { Offer } from '../app/modules/offer/offer.models';
import { OFFER_STATUS } from '../app/modules/offer/offer.constants';
import { Property } from '../app/modules/properties/properties.models';

// Same DNS servers as src/server.ts, so mongodb+srv URLs resolve the same way.
dns.setServers(['8.8.8.8', '1.1.1.1']);

const DRY_RUN = process.argv.includes('--dry-run');

type Drift = { _id: mongoose.Types.ObjectId; stored: unknown; actual: number };

const run = async () => {
  // A dry run only reads: no index builds, no writes.
  await mongoose.connect(
    config.database_url as string,
    DRY_RUN ? { autoIndex: false } : {},
  );
  console.log(`MongoDB connected${DRY_RUN ? ' (dry run: nothing will be written)' : ''}`);

  // Raw driver on both sides: no soft-delete hooks, so deleted listings are
  // included and the offer filter below is exactly what is counted.
  const drifted = (await Property.collection
    .aggregate([
      {
        $lookup: {
          from: Offer.collection.collectionName,
          let: { propertyId: '$_id' },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ['$property', '$$propertyId'] },
                status: { $ne: OFFER_STATUS.withdrawn },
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
    .toArray()) as Drift[];

  const total = await Property.collection.countDocuments();
  console.log(`Properties checked: ${total}, with a wrong totalOffers: ${drifted.length}`);
  drifted.forEach(d =>
    console.log(`  ${d._id.toString()}  ${String(d.stored ?? 'missing')} -> ${d.actual}`),
  );

  if (DRY_RUN || !drifted.length) {
    if (DRY_RUN) console.log('Dry run: nothing written.');
    return;
  }

  const result = await Property.collection.bulkWrite(
    drifted.map(d => ({
      updateOne: { filter: { _id: d._id }, update: { $set: { totalOffers: d.actual } } },
    })),
  );
  console.log(`Documents changed: ${result.modifiedCount}`);
};

run()
  .then(async () => {
    await mongoose.disconnect();
    process.exit(0);
  })
  .catch(async error => {
    console.error('Property offer recount failed:', error);
    await mongoose.disconnect().catch(() => null);
    process.exit(1);
  });
