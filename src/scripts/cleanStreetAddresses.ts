/* eslint-disable no-console */
// Cleanup: some listings have the whole address in `streetAddress`, so the
// city/state/ZIP show twice. Uses the same rule as the website and the API's
// create/update check (src/app/modules/properties/properties.address.ts):
//   "2901 Flemming Rd, Middletown, OH 45042" -> "2901 Flemming Rd"
//   "9227 Cedar Gate Dr Loveland, OH 45140"  -> "9227 Cedar Gate Dr"
//   "9227 Cedar Gate Dr Loveland OH 45140"   -> "9227 Cedar Gate Dr"
//   "123 Main St, Apt 4" stays.
//
//   npm run clean:street-addresses -- --dry-run
//       prints before/after for every listing it would change, plus a review
//       list of streets that still end with their own city/state/ZIP (e.g.
//       "10 Main St Loveland"), which are never changed automatically
//   npm run clean:street-addresses -- --only <id> [--only <id> ...]
//       writes ONLY those listings; the rest is printed for review
//   npm run clean:street-addresses
//       writes every listing in the "to change" list
//
// Includes soft-deleted listings, doesn't touch updatedAt, and each write is
// conditional on the street still being what was read, so a listing edited
// meanwhile is skipped. Safe to re-run: a cleaned street no longer matches.
import dns from 'dns';
import mongoose from 'mongoose';
import config from '../app/config';
import { Property } from '../app/modules/properties/properties.models';
import {
    cleanStreetAddress,
    streetEndsWithCityStateZip,
} from '../app/modules/properties/properties.address';

// Same DNS servers as src/server.ts, so mongodb+srv URLs resolve the same way.
dns.setServers(['8.8.8.8', '1.1.1.1']);

const DRY_RUN = process.argv.includes('--dry-run');
// --only <id> (repeatable): write just these listings.
const ONLY = process.argv
    .map((arg, i) => (arg === '--only' ? process.argv[i + 1] : null))
    .filter((id): id is string => typeof id === 'string');

type Row = {
    _id: mongoose.Types.ObjectId;
    streetAddress: string;
    city?: string;
    state?: string;
    zipCode?: string;
    isDeleted?: boolean;
};

const run = async () => {
    if (!config.database_url) {
        throw new Error('DATABASE_URL is not set in .env');
    }
    // A dry run only reads: no index builds, no writes.
    await mongoose.connect(config.database_url, DRY_RUN ? { autoIndex: false } : {});
    console.log(`MongoDB connected${DRY_RUN ? ' (dry run: nothing will be written)' : ''}`);

    for (const id of ONLY) {
        if (!mongoose.isValidObjectId(id)) throw new Error(`--only "${id}" is not a valid id`);
    }

    // Raw driver: includes soft-deleted listings and skips Mongoose timestamps.
    const rows = (await Property.collection
        .find(
            { streetAddress: { $type: 'string' } },
            { projection: { streetAddress: 1, city: 1, state: 1, zipCode: 1, isDeleted: 1 } },
        )
        .toArray()) as Row[];

    const label = (row: Row) =>
        `${row._id.toString()}${row.isDeleted ? ' (deleted)' : ''}  city="${row.city ?? ''}" state="${row.state ?? ''}" zip="${row.zipCode ?? ''}"`;

    const changes = rows
        .map((row) => ({ row, cleaned: cleanStreetAddress(row.streetAddress, row) }))
        .filter(({ row, cleaned }) => cleaned && cleaned !== row.streetAddress);
    const selected = ONLY.length
        ? changes.filter(({ row }) => ONLY.includes(row._id.toString()))
        : changes;
    const review = rows.filter((row) => streetEndsWithCityStateZip(row.streetAddress, row));

    console.log(
        `Listings checked: ${rows.length}, with city/state/ZIP in the street: ${changes.length}` +
            (ONLY.length ? `, selected with --only: ${selected.length} of ${ONLY.length}` : ''),
    );
    changes.forEach(({ row, cleaned }) => {
        const willWrite = selected.some((change) => change.row._id.equals(row._id));
        console.log(
            `\n  ${willWrite ? '' : '[review only, not changed] '}${label(row)}` +
                `\n    before: "${row.streetAddress}"` +
                `\n    after:  "${cleaned}"`,
        );
    });
    ONLY.filter((id) => !selected.some(({ row }) => row._id.toString() === id)).forEach((id) =>
        console.log(`\n  --only ${id}: not found or nothing to clean`),
    );

    console.log(
        `\nReview (never changed automatically): streets that still end with their own city, state or ZIP: ${review.length}`,
    );
    review.forEach((row) => console.log(`  ${label(row)}  street="${row.streetAddress}"`));

    if (DRY_RUN || !selected.length) {
        if (DRY_RUN) console.log('\nDry run: nothing written.');
        return;
    }

    const result = await Property.collection.bulkWrite(
        selected.map(({ row, cleaned }) => ({
            updateOne: {
                filter: { _id: row._id, streetAddress: row.streetAddress },
                update: { $set: { streetAddress: cleaned } },
            },
        })),
    );
    console.log(`\nListings changed: ${result.modifiedCount} of ${selected.length}`);
};

run()
    .then(async () => {
        await mongoose.disconnect();
        process.exit(0);
    })
    .catch(async (error) => {
        console.error('Street address cleanup failed:', error);
        await mongoose.disconnect().catch(() => null);
        process.exit(1);
    });
