/* eslint-disable no-console */
// Read-only report: BuyerActivity docs whose `buyer` has no users document
// (the dashboard shows these as "Buyer account removed"). Changes nothing.
//
//   npm run report:orphan-buyer-activity
//
// How to read it:
//   - Missing ids that also show up in favorites / offers / messages / chats,
//     spread over a long createdAt range → real users removed from `users`.
//   - Missing ids that show up nowhere else, mostly "firstViewedAt only" rows
//     (a view is recorded from a token alone) → JWTs signed for another
//     environment (dev/staging) accepted here because the secrets are shared.
import dns from 'dns';
import mongoose from 'mongoose';
import config from '../app/config';
import { BuyerActivity } from '../app/modules/buyerActivity/buyerActivity.models';
import { BUYER_ACTIVITY_FIELDS } from '../app/modules/buyerActivity/buyerActivity.constants';
import { User } from '../app/modules/user/user.models';
import { USER_ROLE } from '../app/modules/user/user.constants';
import Favorite from '../app/modules/favorite/favorite.models';
import { Offer } from '../app/modules/offer/offer.models';
import { Message } from '../app/modules/message/message.model';
import { Chat } from '../app/modules/chat/chat.model';

// Same DNS servers as src/server.ts, so mongodb+srv URLs resolve the same way.
dns.setServers(['8.8.8.8', '1.1.1.1']);

const SAMPLE_SIZE = 10;
const ADMIN_ROLES = [USER_ROLE.admin, USER_ROLE.super_admin, USER_ROLE.sub_admin];

// Raw collection + $lookup: soft-delete hooks don't apply, so a soft-deleted
// user still counts as existing. Only a buyer with NO users doc is an orphan.
const orphanMatchStages = () => [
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
];

const fieldSetLabel = (doc: Record<string, unknown>) => {
    const set = BUYER_ACTIVITY_FIELDS.filter(f => doc[f] instanceof Date);
    if (set.length === 0) return '(no activity dates)';
    if (set.length === 1 && set[0] === 'firstViewedAt') return 'firstViewedAt only';
    return set.join(' + ');
};

const run = async () => {
    if (!config.database_url) {
        throw new Error('DATABASE_URL is not set in .env');
    }
    await mongoose.connect(config.database_url, { autoIndex: false });
    const activities = BuyerActivity.collection;

    const total = await activities.countDocuments({});
    const orphans = await activities
        .aggregate([
            ...orphanMatchStages(),
            {
                $project: {
                    buyer: 1,
                    property: 1,
                    createdAt: 1,
                    ...Object.fromEntries(BUYER_ACTIVITY_FIELDS.map(f => [f, 1])),
                },
            },
        ])
        .toArray();

    console.log(`Database: ${mongoose.connection.name}`);
    console.log(`BuyerActivity docs: ${total}`);
    console.log(`  whose buyer has no users doc: ${orphans.length}`);
    if (orphans.length === 0) return;

    // Distinct ids + per-id listing counts.
    const byBuyer = new Map<string, { id: mongoose.Types.ObjectId; listings: Set<string> }>();
    let minCreated: Date | undefined;
    let maxCreated: Date | undefined;
    const fieldSets = new Map<string, number>();
    for (const doc of orphans) {
        const key = String(doc.buyer);
        if (!byBuyer.has(key)) byBuyer.set(key, { id: doc.buyer, listings: new Set() });
        byBuyer.get(key)!.listings.add(String(doc.property));
        const created = doc.createdAt instanceof Date ? doc.createdAt : undefined;
        if (created && (!minCreated || created < minCreated)) minCreated = created;
        if (created && (!maxCreated || created > maxCreated)) maxCreated = created;
        const label = fieldSetLabel(doc);
        fieldSets.set(label, (fieldSets.get(label) ?? 0) + 1);
    }

    console.log(`  distinct missing buyer ids: ${byBuyer.size}`);
    console.log(`  createdAt min: ${minCreated?.toISOString() ?? '-'}`);
    console.log(`  createdAt max: ${maxCreated?.toISOString() ?? '-'}`);

    console.log('\nOrphan docs per field set:');
    const viewOnly = fieldSets.get('firstViewedAt only') ?? 0;
    console.log(`  firstViewedAt only: ${viewOnly}`);
    for (const field of BUYER_ACTIVITY_FIELDS.filter(f => f !== 'firstViewedAt')) {
        const n = orphans.filter(doc => doc[field] instanceof Date).length;
        console.log(`  has ${field}: ${n}`);
    }
    console.log('  exact combinations:');
    for (const [label, n] of [...fieldSets].sort((a, b) => b[1] - a[1])) {
        console.log(`    ${label}: ${n}`);
    }

    // Where else do the missing ids appear? (all of them, then a sample)
    const allIds = [...byBuyer.values()].map(b => b.id);
    const missingKeys = new Set(byBuyer.keys());
    // distinct() on an array field (chats.participants) returns every element
    // of the matching docs, so keep only the missing ids.
    const idsIn = async (coll: mongoose.mongo.Collection, field: string) =>
        new Set(
            (await coll.distinct(field, { [field]: { $in: allIds } }))
                .map(id => String(id))
                .filter(id => missingKeys.has(id)),
        );
    const [inFavorites, inOffers, inMessages, inChats] = await Promise.all([
        idsIn(Favorite.collection, 'user'),
        idsIn(Offer.collection, 'buyer'),
        idsIn(Message.collection, 'senderId'),
        idsIn(Chat.collection, 'participants'),
    ]);
    const anywhere = allIds.filter(id => {
        const k = String(id);
        return inFavorites.has(k) || inOffers.has(k) || inMessages.has(k) || inChats.has(k);
    }).length;
    console.log('\nMissing ids that also appear in:');
    console.log(`  favorites.user: ${inFavorites.size}`);
    console.log(`  offers.buyer: ${inOffers.size}`);
    console.log(`  messages.senderId: ${inMessages.size}`);
    console.log(`  chats.participants: ${inChats.size}`);
    console.log(`  any of these: ${anywhere} of ${allIds.length}`);

    const sample = [...byBuyer.entries()]
        .sort((a, b) => b[1].listings.size - a[1].listings.size)
        .slice(0, SAMPLE_SIZE);
    console.log(`\nSample (up to ${SAMPLE_SIZE} ids, most listings first):`);
    for (const [key, { listings }] of sample) {
        const flag = (s: Set<string>) => (s.has(key) ? 'yes' : 'no');
        console.log(
            `  ${key}  listings=${listings.size}  favorites=${flag(inFavorites)}  offers=${flag(inOffers)}  messages=${flag(inMessages)}  chats=${flag(inChats)}`,
        );
    }

    const adminIds = new Set(
        (
            await User.collection
                .find({ role: { $in: ADMIN_ROLES } }, { projection: { _id: 1 } })
                .toArray()
        ).map(u => String(u._id)),
    );
    // An admin who still has a users doc can't be an orphan (the $lookup finds
    // them), so this is 0 unless the ids came from elsewhere; kept as a check.
    const adminMatches = allIds.filter(id => adminIds.has(String(id)));
    console.log(
        `\nMissing ids equal to an admin's _id (admin/super_admin/sub_admin): ${adminMatches.length}` +
            (adminMatches.length ? ` (${adminMatches.join(', ')})` : ''),
    );
};

run()
    .catch(err => {
        console.error(err);
        process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
