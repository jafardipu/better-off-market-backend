/* eslint-disable no-console */
// Migration for the "Major Components" ages (roofAge, heatingAge, coolingAge,
// waterHeatingAge). Before the web change (live since WEB_CHANGE_AT) the form
// saved a BLANK age as 0; since then 0 means "New" and a blank is null/missing.
// So a 0 saved before the change must be unset, and a 0 saved after it may be
// a real "New" and is only changed when the client confirms it.
//
//   npm run clear:zero-component-ages -- --dry-run [options]   (prints, writes nothing)
//   npm run clear:zero-component-ages -- [options]             (writes the same changes)
//
// Options:
//   --include <id>             always unset every age that is 0 on this listing
//                              (known to be saved before the change), whatever
//                              its updatedAt. Repeatable.
//   --blank <id>=<f1>,<f2>     unset only these fields (when 0) on this listing:
//                              for listings saved after the change, once the
//                              client confirms the 0 means blank. Repeatable.
//   --before <ISO date>        cutoff (default WEB_CHANGE_AT): any other listing
//                              with an age of 0 and updatedAt before it is
//                              unset too.
//   --created-before <ISO>     cutoff on the listing's CREATION time instead
//                              (createdAt, else the _id time): every 0 on a
//                              listing created before it is unset. Use it when
//                              the client confirms no 0 on those listings is a
//                              real "New" (2026-12-12: --created-before
//                              2026-12-12T00:00:00Z). Replaces --before.
//
// Listings with an age of 0 and updatedAt at/after the cutoff that aren't named
// are printed for review and never changed. Note that updatedAt also moves on
// views, saves, offers and RSVPs (counter updates), so an old listing can be in
// the review list just because someone viewed it after the change.
//
// Raw collection: includes soft-deleted listings and every status, and doesn't
// touch updatedAt. Each write unsets a field only while it is still 0, so a
// listing given a real age meanwhile keeps it. Safe to re-run.
import dns from 'dns';
import mongoose from 'mongoose';
import config from '../app/config';
import { Property } from '../app/modules/properties/properties.models';
import { COMPONENT_AGE_FIELDS } from '../app/modules/properties/properties.ages';

// Same DNS servers as src/server.ts, so mongodb+srv URLs resolve the same way.
dns.setServers(['8.8.8.8', '1.1.1.1']);

const WEB_CHANGE_AT = '2026-12-10T03:30:00Z';

type AgeField = (typeof COMPONENT_AGE_FIELDS)[number];

const argValues = (flag: string) =>
    process.argv
        .map((arg, i) => (arg === flag ? process.argv[i + 1] : null))
        .filter((value): value is string => typeof value === 'string');

const parseArgs = () => {
    const include = new Set(argValues('--include'));
    const blank = new Map<string, AgeField[]>();
    for (const value of argValues('--blank')) {
        const [id, list = ''] = value.split('=');
        const fields = list.split(',').map(f => f.trim()).filter(Boolean);
        const bad = fields.filter(f => !(COMPONENT_AGE_FIELDS as readonly string[]).includes(f));
        if (!fields.length || bad.length) {
            throw new Error(
                `Bad --blank "${value}": use --blank <id>=<field>[,<field>] with fields from ${COMPONENT_AGE_FIELDS.join(', ')}`,
            );
        }
        blank.set(id, [...(blank.get(id) ?? []), ...(fields as AgeField[])]);
    }
    for (const id of [...include, ...blank.keys()]) {
        if (!mongoose.isValidObjectId(id)) throw new Error(`"${id}" is not a valid id`);
    }
    const createdArg = argValues('--created-before')[0];
    if (createdArg && argValues('--before').length) {
        throw new Error('Use either --before or --created-before, not both');
    }
    const flag = createdArg ? '--created-before' : '--before';
    const beforeArg = createdArg ?? argValues('--before')[0] ?? WEB_CHANGE_AT;
    const before = new Date(beforeArg);
    if (Number.isNaN(before.getTime())) throw new Error(`Bad ${flag} "${beforeArg}"`);
    return { include, blank, before, byCreated: Boolean(createdArg) };
};

const run = async () => {
    if (!config.database_url) {
        throw new Error('DATABASE_URL is not set in .env');
    }
    const DRY_RUN = process.argv.includes('--dry-run');
    const { include, blank, before, byCreated } = parseArgs();

    // A dry run only reads: no index builds, no writes.
    await mongoose.connect(config.database_url, DRY_RUN ? { autoIndex: false } : {});
    console.log(
        `MongoDB connected (${mongoose.connection.name})${DRY_RUN ? ' (dry run: nothing will be written)' : ''}`,
    );
    console.log(`Cutoff: ${byCreated ? 'created' : 'updatedAt'} before ${before.toISOString()}`);

    const properties = Property.collection;
    const rows = await properties
        .find(
            { $or: COMPONENT_AGE_FIELDS.map(field => ({ [field]: 0 })) },
            {
                projection: {
                    streetAddress: 1,
                    city: 1,
                    status: 1,
                    isDeleted: 1,
                    createdAt: 1,
                    updatedAt: 1,
                    ...Object.fromEntries(COMPONENT_AGE_FIELDS.map(f => [f, 1])),
                },
            },
        )
        .toArray();

    const describe = (row: (typeof rows)[number]) =>
        `${row._id.toString()}  ${[row.streetAddress, row.city].filter(Boolean).join(', ') || '(no address)'}` +
        `  [${row.status ?? '-'}${row.isDeleted ? ', deleted' : ''}]` +
        `  created ${row.createdAt?.toISOString?.() ?? '-'}  updated ${row.updatedAt?.toISOString?.() ?? '-'}`;

    const changes: { row: (typeof rows)[number]; fields: AgeField[]; why: string }[] = [];
    const review: { row: (typeof rows)[number]; fields: AgeField[] }[] = [];
    for (const row of rows) {
        const id = row._id.toString();
        const zeros = COMPONENT_AGE_FIELDS.filter(field => row[field] === 0);
        // createdAt, else the creation time in the ObjectId.
        const createdAt =
            row.createdAt instanceof Date ? row.createdAt : (row._id as mongoose.Types.ObjectId).getTimestamp();
        const savedBefore = byCreated
            ? createdAt < before
            : row.updatedAt instanceof Date && row.updatedAt < before;
        if (include.has(id)) {
            changes.push({ row, fields: zeros, why: '--include' });
        } else if (blank.has(id)) {
            const fields = zeros.filter(f => blank.get(id)!.includes(f));
            const rest = zeros.filter(f => !fields.includes(f));
            if (fields.length) changes.push({ row, fields, why: '--blank (confirmed)' });
            if (rest.length) review.push({ row, fields: rest });
        } else if (savedBefore) {
            changes.push({
                row,
                fields: zeros,
                why: byCreated ? 'created before the cutoff' : 'saved before the cutoff',
            });
        } else {
            review.push({ row, fields: zeros });
        }
    }

    const found = new Set(rows.map(row => row._id.toString()));
    for (const id of [...include, ...blank.keys()].filter(id => !found.has(id))) {
        console.log(`  ${id}: not found or no age of 0 (nothing to do)`);
    }

    console.log(`\nWill unset (${changes.length} listings):`);
    changes.forEach(({ row, fields, why }) =>
        console.log(`  ${describe(row)}\n      unset: ${fields.join(', ')}   (${why})`),
    );
    const perField = Object.fromEntries(
        COMPONENT_AGE_FIELDS.map(f => [f, changes.filter(c => c.fields.includes(f)).length]),
    );
    console.log('  per field: ' + COMPONENT_AGE_FIELDS.map(f => `${f} ${perField[f]}`).join(', '));

    console.log(
        `\nReview, NOT changed (${review.length} listings): an age of 0 on a listing ${byCreated ? 'created' : 'saved'} at/after the cutoff may be a real "New". ` +
            'Confirm with the client, then pass --blank <id>=<fields>.',
    );
    review.forEach(({ row, fields }) => console.log(`  ${describe(row)}\n      age 0: ${fields.join(', ')}`));

    if (DRY_RUN || !changes.length) {
        if (DRY_RUN) console.log('\nDry run: nothing written.');
        return;
    }

    const result = await properties.bulkWrite(
        changes.map(({ row, fields }) => ({
            updateOne: {
                // Only while every one of these fields is still 0.
                filter: { _id: row._id, ...Object.fromEntries(fields.map(f => [f, 0])) },
                update: { $unset: Object.fromEntries(fields.map(f => [f, ''])) },
            },
        })),
        { ordered: false },
    );
    console.log(`\nListings changed: ${result.modifiedCount} of ${changes.length}`);
};

run()
    .catch(err => {
        console.error(err);
        process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
