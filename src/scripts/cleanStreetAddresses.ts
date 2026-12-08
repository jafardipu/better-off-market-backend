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
import dns from 'dns';
import mongoose from 'mongoose';
import config from '../app/config';
import { Property } from '../app/modules/properties/properties.models';
import { cleanStreetAddress } from '../app/modules/properties/properties.address';

// Same DNS servers as src/server.ts, so mongodb+srv URLs resolve the same way.
dns.setServers(['8.8.8.8', '1.1.1.1']);

const DRY_RUN = process.argv.includes('--dry-run');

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

    // Only streets with a comma can hold extra pieces. Raw driver: includes
    // soft-deleted listings and skips Mongoose timestamps.
    const rows = (await Property.collection
        .find(
            { streetAddress: { $type: 'string', $regex: ',' } },
            { projection: { streetAddress: 1, city: 1, state: 1, zipCode: 1, isDeleted: 1 } },
        )
        .toArray()) as Row[];

    const changes = rows
        .map((row) => ({ row, cleaned: cleanStreetAddress(row.streetAddress, row) }))
        .filter(({ row, cleaned }) => cleaned && cleaned !== row.streetAddress);

    console.log(`Listings with a comma in the street: ${rows.length}, to change: ${changes.length}`);
    changes.forEach(({ row, cleaned }) => {
        console.log(
            `\n  ${row._id.toString()}${row.isDeleted ? ' (deleted)' : ''}  city="${row.city ?? ''}" state="${row.state ?? ''}" zip="${row.zipCode ?? ''}"` +
                `\n    before: "${row.streetAddress}"` +
                `\n    after:  "${cleaned}"`,
        );
    });

    if (DRY_RUN || !changes.length) {
        if (DRY_RUN) console.log('\nDry run: nothing written.');
        return;
    }

    const result = await Property.collection.bulkWrite(
        changes.map(({ row, cleaned }) => ({
            updateOne: {
                filter: { _id: row._id, streetAddress: row.streetAddress },
                update: { $set: { streetAddress: cleaned } },
            },
        })),
    );
    console.log(`\nListings changed: ${result.modifiedCount} of ${changes.length}`);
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
