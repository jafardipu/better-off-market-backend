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
import dns from 'dns';
import mongoose from 'mongoose';
import config from '../app/config';
import { Property } from '../app/modules/properties/properties.models';

// Same DNS servers as src/server.ts, so mongodb+srv URLs resolve the same way.
dns.setServers(['8.8.8.8', '1.1.1.1']);

const DRY_RUN = process.argv.includes('--dry-run');
const FIELDS = ['streetAddress', 'state', 'city', 'zipCode', 'county'] as const;

const isString = (field: string) => ({ $eq: [{ $type: `$${field}` }, 'string'] });
const trimmed = (field: string) => ({ $trim: { input: `$${field}` } });
// $and short-circuits, so $trim never sees a non-string.
const isUntrimmed = (field: string) => ({
  $and: [isString(field), { $ne: [trimmed(field), `$${field}`] }],
});
const isBlankAfterTrim = (field: string) => ({
  $and: [isString(field), { $eq: [trimmed(field), ''] }],
});

const filter = { $expr: { $or: FIELDS.map(isUntrimmed) } };

const run = async () => {
  // A dry run only reads: no index builds, no writes.
  await mongoose.connect(
    config.database_url as string,
    DRY_RUN ? { autoIndex: false } : {},
  );
  console.log(`MongoDB connected${DRY_RUN ? ' (dry run: nothing will be written)' : ''}`);

  // Raw driver: includes soft-deleted listings and skips Mongoose timestamps.
  const [counts] = await Property.collection
    .aggregate([
      { $match: filter },
      {
        $group: {
          _id: null,
          documents: { $sum: 1 },
          ...Object.fromEntries(
            FIELDS.flatMap(field => [
              [field, { $sum: { $cond: [isUntrimmed(field), 1, 0] } }],
              [`${field}Blank`, { $sum: { $cond: [isBlankAfterTrim(field), 1, 0] } }],
            ]),
          ),
        },
      },
    ])
    .toArray();

  console.log(`Properties with untrimmed address fields: ${counts?.documents ?? 0}`);
  FIELDS.forEach(field => {
    const blank = counts?.[`${field}Blank`] ?? 0;
    console.log(
      `  ${field.padEnd(14)} ${counts?.[field] ?? 0}${blank ? ` (${blank} only whitespace, will become empty)` : ''}`,
    );
  });

  if (DRY_RUN || !counts?.documents) {
    if (DRY_RUN) console.log('Dry run: nothing written.');
    return;
  }

  // A missing field stays missing: "$field" on a missing field adds nothing.
  const result = await Property.collection.updateMany(filter, [
    {
      $set: Object.fromEntries(
        FIELDS.map(field => [
          field,
          { $cond: [isString(field), trimmed(field), `$${field}`] },
        ]),
      ),
    },
  ]);
  console.log(`Documents changed: ${result.modifiedCount} (matched ${result.matchedCount})`);
};

run()
  .then(async () => {
    await mongoose.disconnect();
    process.exit(0);
  })
  .catch(async error => {
    console.error('Property address trim failed:', error);
    await mongoose.disconnect().catch(() => null);
    process.exit(1);
  });
