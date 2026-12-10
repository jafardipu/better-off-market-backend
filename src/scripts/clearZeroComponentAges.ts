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
import dns from 'dns';
import mongoose from 'mongoose';
import config from '../app/config';
import { Property } from '../app/modules/properties/properties.models';
import { COMPONENT_AGE_FIELDS } from '../app/modules/properties/properties.ages';

// Same DNS servers as src/server.ts, so mongodb+srv URLs resolve the same way.
dns.setServers(['8.8.8.8', '1.1.1.1']);

const DRY_RUN = process.argv.includes('--dry-run');
const FORCE = process.argv.includes('--force');
const MARKER_ID = 'clear-zero-component-ages';

type MarkerDoc = { _id: string; ranAt: Date; modified: Record<string, number> };

const run = async () => {
    if (!config.database_url) {
        throw new Error('DATABASE_URL is not set in .env');
    }
    // A dry run only reads: no index builds, no writes.
    await mongoose.connect(config.database_url, DRY_RUN ? { autoIndex: false } : {});
    console.log(
        `MongoDB connected (${mongoose.connection.name})${DRY_RUN ? ' (dry run: nothing will be written)' : ''}`,
    );

    const markers = mongoose.connection.db!.collection<MarkerDoc>('migrations');
    const marker = await markers.findOne({ _id: MARKER_ID });
    if (marker) {
        console.log(
            `WARNING: this migration already ran on ${marker.ranAt.toISOString()}. A 0 stored since then means "New".`,
        );
        if (!DRY_RUN && !FORCE) {
            console.log('Refusing to run again. Pass --force only if you are sure every 0 still means "not entered".');
            return;
        }
    }

    const properties = Property.collection;
    const zeroFilter = { $or: COMPONENT_AGE_FIELDS.map(field => ({ [field]: 0 })) };
    const rows = await properties
        .find(zeroFilter, {
            projection: { streetAddress: 1, city: 1, isDeleted: 1, ...Object.fromEntries(COMPONENT_AGE_FIELDS.map(f => [f, 1])) },
        })
        .toArray();

    const perField: Record<string, number> = Object.fromEntries(COMPONENT_AGE_FIELDS.map(f => [f, 0]));
    for (const row of rows) {
        const fields = COMPONENT_AGE_FIELDS.filter(field => row[field] === 0);
        fields.forEach(field => (perField[field] += 1));
        console.log(
            `  ${row._id.toString()}  ${[row.streetAddress, row.city].filter(Boolean).join(', ') || '(no address)'}${
                row.isDeleted ? ' [deleted]' : ''
            }  unset: ${fields.join(', ')}`,
        );
    }

    console.log(`\nProperties with at least one age of 0: ${rows.length}`);
    for (const field of COMPONENT_AGE_FIELDS) {
        console.log(`  ${field}: ${perField[field]}`);
    }

    if (DRY_RUN || !rows.length) {
        if (DRY_RUN) console.log('Dry run: nothing written.');
        return;
    }

    // One update per field, each only where that field is still 0.
    const result = await properties.bulkWrite(
        COMPONENT_AGE_FIELDS.map(field => ({
            updateMany: { filter: { [field]: 0 }, update: { $unset: { [field]: '' } } },
        })),
        { ordered: false },
    );
    console.log(`\nAge fields unset: ${result.modifiedCount} (on ${rows.length} properties)`);

    await markers.updateOne(
        { _id: MARKER_ID },
        { $set: { ranAt: new Date(), modified: perField } },
        { upsert: true },
    );
    console.log(`Marker saved: migrations._id = "${MARKER_ID}".`);
};

run()
    .catch(err => {
        console.error(err);
        process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
