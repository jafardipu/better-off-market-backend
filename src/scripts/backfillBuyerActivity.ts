/* eslint-disable no-console */
// One-time backfill of BuyerActivity from existing data.
//
//   npm run backfill:buyer-activity                 (from the repo root, uses .env)
//   node dist/scripts/backfillBuyerActivity.js      (after `npm run build`)
//   add `-- --dry-run` (npm) or `--dry-run` (node) to print the counts without writing
//
// Safe to run more than once: every write is the same $min upsert the live
// tracking uses, so earlier dates win and nothing is ever moved later or cleared.
//
// Backfilled:
//   firstSavedAt          earliest favorite per user + property. Unsaving hard-deletes
//                         the favorite, so a save removed before tracking went live is lost.
//   firstRsvpAt           earliest open-house RSVP
//   firstOfferSubmittedAt earliest offer per buyer + property (incl. withdrawn/deleted)
//   firstNegotiationAt    earliest counter-offer (offer history entry after round 1)
//   firstMessagedSellerAt earliest chat message with propertyInfo sent by a
//                         non-seller to that property's seller. Messages WITHOUT
//                         propertyInfo follow the live rule: they count on every
//                         listing of the receiver on which the sender has other
//                         activity (or an offer), using the first such message
//                         sent at or after that activity began. The automatic
//                         "I plan to attend this open house." message sent on
//                         an RSVP is skipped: it is not the buyer writing to the
//                         seller (live tracking doesn't count it either).
// Not backfilled:
//   firstViewedAt         views were only counted, never linked to users.
import dns from 'dns';
import mongoose, { Types } from 'mongoose';
import config from '../app/config';
import { BuyerActivity } from '../app/modules/buyerActivity/buyerActivity.models';
import {
  BUYER_ACTIVITY_FIELDS,
  OPEN_HOUSE_RSVP_MESSAGE_TEXT,
} from '../app/modules/buyerActivity/buyerActivity.constants';
import { TBuyerActivityField } from '../app/modules/buyerActivity/buyerActivity.interface';
import Favorite from '../app/modules/favorite/favorite.models';
import { OpenHouseRsvp } from '../app/modules/OpenHouseRsvp/OpenHouseRsvp.model';
import { Offer } from '../app/modules/offer/offer.models';
import { Message } from '../app/modules/message/message.model';
import { Property } from '../app/modules/properties/properties.models';
import { User } from '../app/modules/user/user.models';
import { isTrackableBuyer } from '../app/modules/buyerActivity/buyerActivity.utils';

// Same DNS servers as src/server.ts, so mongodb+srv URLs resolve the same way.
dns.setServers(['8.8.8.8', '1.1.1.1']);

const BATCH_SIZE = 500;
const DRY_RUN = process.argv.includes('--dry-run');

type TRow = { buyer: Types.ObjectId; property: Types.ObjectId; at: Date };

// The raw driver (`.collection`) is used on purpose: it skips the soft-delete
// hooks, so unsaved favorites and deleted offers still count as activity.
const groupEarliest = (idFields: { buyer: string; property: string }, at: string) => [
  {
    $group: {
      _id: { buyer: idFields.buyer, property: idFields.property },
      at: { $min: at },
    },
  },
  {
    $project: {
      _id: 0,
      buyer: '$_id.buyer',
      property: '$_id.property',
      at: 1,
    },
  },
];

const sources: { field: TBuyerActivityField; load: () => Promise<TRow[]> }[] = [
  {
    field: 'firstSavedAt',
    load: () =>
      Favorite.collection
        .aggregate<TRow>(groupEarliest({ buyer: '$user', property: '$property' }, '$createdAt'))
        .toArray(),
  },
  {
    field: 'firstRsvpAt',
    load: () =>
      OpenHouseRsvp.collection
        .aggregate<TRow>(groupEarliest({ buyer: '$buyer', property: '$property' }, '$createdAt'))
        .toArray(),
  },
  {
    field: 'firstOfferSubmittedAt',
    load: () =>
      Offer.collection
        .aggregate<TRow>(groupEarliest({ buyer: '$buyer', property: '$property' }, '$createdAt'))
        .toArray(),
  },
  {
    field: 'firstNegotiationAt',
    load: () =>
      Offer.collection
        .aggregate<TRow>([
          { $unwind: '$history' },
          { $match: { 'history.round': { $gt: 1 } } },
          // History entries carry their own createdAt; fall back to the
          // offer's updatedAt for any entry without one.
          {
            $set: { negotiatedAt: { $ifNull: ['$history.createdAt', '$updatedAt'] } },
          },
          ...groupEarliest({ buyer: '$buyer', property: '$property' }, '$negotiatedAt'),
        ])
        .toArray(),
  },
];

// Messages need the property's seller to decide whether they count, so they
// are grouped by sender + receiver + property and filtered after the seller
// lookup.
const loadMessageRows = () =>
  Message.collection
    .aggregate<TRow & { receiver: Types.ObjectId }>([
      {
        $match: {
          'propertyInfo._id': { $exists: true, $ne: null },
          text: { $ne: OPEN_HOUSE_RSVP_MESSAGE_TEXT },
        },
      },
      {
        $group: {
          _id: {
            buyer: '$senderId',
            receiver: '$receiverId',
            property: '$propertyInfo._id',
          },
          at: { $min: '$createdAt' },
        },
      },
      {
        $project: {
          _id: 0,
          buyer: '$_id.buyer',
          receiver: '$_id.receiver',
          property: '$_id.property',
          at: 1,
        },
      },
    ])
    .toArray();

const loadSellers = async (propertyIds: Types.ObjectId[]) => {
  const sellers = new Map<string, Types.ObjectId | null>();
  for (let i = 0; i < propertyIds.length; i += BATCH_SIZE) {
    const batch = propertyIds.slice(i, i + BATCH_SIZE);
    // Raw driver: includes soft-deleted listings (the activity still happened).
    const docs = await Property.collection
      .find({ _id: { $in: batch } }, { projection: { seller: 1 } })
      .toArray();
    docs.forEach(doc =>
      sellers.set(String(doc._id), (doc.seller as Types.ObjectId) ?? null),
    );
  }
  return sellers;
};

type TPair = {
  buyer: Types.ObjectId;
  property: Types.ObjectId;
  seller: Types.ObjectId | null;
  fields: Partial<Record<TBuyerActivityField, Date>>;
  earliest: Date;
  latest: Date;
};

const isValidDate = (value: unknown): value is Date =>
  value instanceof Date && !Number.isNaN(value.getTime());

// Messages without a listing (chat opened from Messages, a profile, or an old
// "Message Seller" link). `propertyInfo._id: null` also matches a missing field.
const NO_LISTING_MESSAGE_MATCH = {
  'propertyInfo._id': null,
  text: { $ne: OPEN_HOUSE_RSVP_MESSAGE_TEXT },
};

type TNoListingGroup = {
  sender: Types.ObjectId;
  receiver: Types.ObjectId;
  first: Date;
};

// Earliest message without a listing per sender + receiver.
const loadNoListingMessageGroups = () =>
  Message.collection
    .aggregate<TNoListingGroup>([
      { $match: NO_LISTING_MESSAGE_MATCH },
      {
        $group: {
          _id: { sender: '$senderId', receiver: '$receiverId' },
          first: { $min: '$createdAt' },
        },
      },
      {
        $project: {
          _id: 0,
          sender: '$_id.sender',
          receiver: '$_id.receiver',
          first: 1,
        },
      },
    ])
    .toArray();

// Earliest message without a listing from sender to receiver at or after `start`
// (uses the { senderId, receiverId } index).
const firstNoListingMessageSince = async (
  sender: Types.ObjectId,
  receiver: Types.ObjectId,
  start: Date,
): Promise<Date | null> => {
  const [doc] = await Message.collection
    .find(
      {
        ...NO_LISTING_MESSAGE_MATCH,
        senderId: sender,
        receiverId: receiver,
        createdAt: { $gte: start },
      },
      { projection: { createdAt: 1 } },
    )
    .sort({ createdAt: 1 })
    .limit(1)
    .toArray();
  return isValidDate(doc?.createdAt) ? doc.createdAt : null;
};

type TExistingActivity = {
  buyer: Types.ObjectId;
  property: Types.ObjectId;
} & Partial<Record<TBuyerActivityField, Date | null>>;

// BuyerActivity docs that already exist for these buyers (live tracking or an
// earlier run), so their activity also qualifies messages without a listing.
const loadExistingActivity = async (buyerIds: Types.ObjectId[]) => {
  const docs: TExistingActivity[] = [];
  const projection = Object.fromEntries([
    ['buyer', 1],
    ['property', 1],
    ...BUYER_ACTIVITY_FIELDS.map(field => [field, 1]),
  ]);
  for (let i = 0; i < buyerIds.length; i += BATCH_SIZE) {
    const batch = buyerIds.slice(i, i + BATCH_SIZE);
    const found = await BuyerActivity.collection
      .find<TExistingActivity>({ buyer: { $in: batch } }, { projection })
      .toArray();
    docs.push(...found);
  }
  return docs;
};

const run = async () => {
  // A dry run only reads: no index builds, no writes.
  await mongoose.connect(
    config.database_url as string,
    DRY_RUN ? { autoIndex: false } : {},
  );
  console.log(`MongoDB connected${DRY_RUN ? ' (dry run: nothing will be written)' : ''}`);

  // The unique { buyer, property } index must exist before upserting.
  if (!DRY_RUN) await BuyerActivity.createIndexes();

  const rowsByField: { field: TBuyerActivityField; rows: TRow[] }[] = [];
  for (const source of sources) {
    rowsByField.push({ field: source.field, rows: await source.load() });
  }
  const messageRows = await loadMessageRows();
  const noListingGroups = (await loadNoListingMessageGroups()).filter(
    group =>
      group.sender &&
      group.receiver &&
      isValidDate(group.first) &&
      String(group.sender) !== String(group.receiver),
  );
  const noListingSenders = new Map<string, Types.ObjectId>();
  noListingGroups.forEach(group =>
    noListingSenders.set(String(group.sender), group.sender),
  );
  const existingActivity = await loadExistingActivity([
    ...noListingSenders.values(),
  ]);

  const propertyIds = new Map<string, Types.ObjectId>();
  [
    ...rowsByField.flatMap(({ rows }) => rows),
    ...messageRows,
    ...existingActivity,
  ].forEach(row => {
    if (row.property) propertyIds.set(String(row.property), row.property);
  });
  const sellers = await loadSellers([...propertyIds.values()]);

  const pairs = new Map<string, TPair>();
  const stats: Record<string, { found: number; kept: number }> = {};

  const addRow = (
    field: TBuyerActivityField,
    row: TRow,
    statsKey: string = field,
  ) => {
    stats[statsKey] = stats[statsKey] ?? { found: 0, kept: 0 };
    stats[statsKey].found += 1;

    if (!row.buyer || !row.property || !isValidDate(row.at)) return;
    const propertyKey = String(row.property);
    if (!sellers.has(propertyKey)) return; // listing no longer exists
    const seller = sellers.get(propertyKey) ?? null;
    if (seller && String(seller) === String(row.buyer)) return; // own listing

    const key = `${String(row.buyer)}:${propertyKey}`;
    const pair =
      pairs.get(key) ??
      ({
        buyer: row.buyer,
        property: row.property,
        seller,
        fields: {},
        earliest: row.at,
        latest: row.at,
      } as TPair);

    const current = pair.fields[field];
    if (!current || row.at < current) pair.fields[field] = row.at;
    if (row.at < pair.earliest) pair.earliest = row.at;
    if (row.at > pair.latest) pair.latest = row.at;
    pairs.set(key, pair);
    stats[statsKey].kept += 1;
  };

  rowsByField.forEach(({ field, rows }) => rows.forEach(row => addRow(field, row)));

  // A message counts only when it went TO the property's seller.
  messageRows.forEach(row => {
    const seller = sellers.get(String(row.property));
    if (!seller || String(row.receiver) !== String(seller)) {
      stats.firstMessagedSellerAt = stats.firstMessagedSellerAt ?? { found: 0, kept: 0 };
      stats.firstMessagedSellerAt.found += 1;
      return;
    }
    addRow('firstMessagedSellerAt', row);
  });

  // Messages without a listing, same rule as live tracking: they count on each
  // listing of the receiver on which the sender already had activity (from
  // this run or an existing BuyerActivity doc; offers are included above).
  // "Already" means the message was sent at or after that activity began, so
  // the first such message is used.
  // buyer → listing → earliest activity, only for buyers who sent such messages.
  // Built before any of these messages are added, so they can't qualify each other.
  type TStart = { property: Types.ObjectId; start: Date };
  const activityStarts = new Map<string, Map<string, TStart>>();
  const noteStart = (buyer: Types.ObjectId, property: Types.ObjectId, at: unknown) => {
    const buyerKey = String(buyer);
    if (!property || !isValidDate(at) || !noListingSenders.has(buyerKey)) return;
    const listings = activityStarts.get(buyerKey) ?? new Map<string, TStart>();
    const current = listings.get(String(property));
    if (!current || at < current.start) listings.set(String(property), { property, start: at });
    activityStarts.set(buyerKey, listings);
  };
  pairs.forEach(pair => noteStart(pair.buyer, pair.property, pair.earliest));
  existingActivity.forEach(doc =>
    BUYER_ACTIVITY_FIELDS.forEach(field => noteStart(doc.buyer, doc.property, doc[field])),
  );

  const NO_LISTING_STATS_KEY = 'firstMessagedSellerAt (no listing)';
  for (const group of noListingGroups) {
    const receiverKey = String(group.receiver);
    const listings = activityStarts.get(String(group.sender))?.values() ?? [];
    for (const { property, start } of listings) {
      const seller = sellers.get(String(property));
      if (!seller || String(seller) !== receiverKey) continue;

      const at =
        group.first >= start
          ? group.first
          : await firstNoListingMessageSince(group.sender, group.receiver, start);
      if (!at) {
        // Every message to the seller came before any activity on this listing.
        stats[NO_LISTING_STATS_KEY] = stats[NO_LISTING_STATS_KEY] ?? { found: 0, kept: 0 };
        stats[NO_LISTING_STATS_KEY].found += 1;
        continue;
      }
      addRow('firstMessagedSellerAt', { buyer: group.sender, property, at }, NO_LISTING_STATS_KEY);
    }
  }

  // Same rule as live tracking (isTrackableBuyer): only existing, not deleted
  // users with the regular `user` role get activity. Raw driver, so deleted
  // users are returned and then excluded by the rule.
  const buyerIds = [...new Map([...pairs.values()].map(p => [String(p.buyer), p.buyer])).values()];
  const buyerDocs = await User.collection
    .find({ _id: { $in: buyerIds } }, { projection: { role: 1, isDeleted: 1 } })
    .toArray();
  const trackable = new Set(buyerDocs.filter(doc => isTrackableBuyer({ role: doc.role, isDeleted: doc.isDeleted })).map(doc => String(doc._id)));
  const skippedBuyers = buyerIds.filter(id => !trackable.has(String(id))).length;
  console.log(`Buyers skipped (no account, deleted, or not a regular user): ${skippedBuyers}`);

  // One upsert per buyer + property. $min only ever moves dates earlier.
  // createdAt/updatedAt are widened to cover the backfilled activity.
  const ops = [...pairs.values()].filter(pair => trackable.has(String(pair.buyer))).map(pair => ({
    updateOne: {
      filter: { buyer: pair.buyer, property: pair.property },
      update: {
        $min: { ...pair.fields, createdAt: pair.earliest },
        $max: { updatedAt: pair.latest },
        $setOnInsert: { seller: pair.seller },
      },
      upsert: true,
    },
  }));

  console.log('Rows found / used per field (skipped = own listing, missing listing, or not sent to the seller):');
  Object.entries(stats).forEach(([field, { found, kept }]) =>
    console.log(`  ${field.padEnd(36)} ${found} found, ${kept} used`),
  );
  console.log(`Buyer + property pairs: ${ops.length}`);
  if (DRY_RUN) {
    console.log('Dry run: nothing written.');
    return;
  }

  let upserted = 0;
  let modified = 0;
  for (let i = 0; i < ops.length; i += BATCH_SIZE) {
    const batch = ops.slice(i, i + BATCH_SIZE);
    let result;
    try {
      result = await BuyerActivity.collection.bulkWrite(batch, { ordered: false });
    } catch (error) {
      // A live request may have created the same buyer + property between
      // our read and write. The writes are idempotent, so retry the batch once.
      if ((error as { code?: number })?.code !== 11000) throw error;
      result = await BuyerActivity.collection.bulkWrite(batch, { ordered: false });
    }
    upserted += result.upsertedCount;
    modified += result.modifiedCount;
  }

  console.log(`  created: ${upserted}`);
  console.log(`  updated: ${modified}`);
  console.log(`  already up to date: ${ops.length - upserted - modified}`);
};

run()
  .then(async () => {
    await mongoose.disconnect();
    process.exit(0);
  })
  .catch(async error => {
    console.error('Buyer activity backfill failed:', error);
    await mongoose.disconnect().catch(() => null);
    process.exit(1);
  });
