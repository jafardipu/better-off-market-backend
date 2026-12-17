import httpStatus from 'http-status';
import AppError from '../../error/AppError';
import QueryBuilder from '../../class/builder/QueryBuilder';
import { IProperty } from './properties.interface';
import {
  PROPERTY_STATUS,
  PROPERTY_TYPES,
  propertySearchableFields,
  STATUS,
} from './properties.constants';
import { Property } from './properties.models';
import { Types } from 'mongoose';
import { FilterQuery, PipelineStage } from 'mongoose';
import { notifySaversOfPriceChange } from './properties.priceAlert';
import { STREET_ADDRESS_ONLY_MESSAGE, streetHasCityStateZip } from './properties.address';
import { notifySubscribersOfNewListing } from './properties.listingAlert';
import { notifySubscribersOfPriceChange, propertyAddress, PropertySearchQuery, toArray } from './properties.utils';
import { deleteRemovedPropertyFiles } from './properties.files';
import { PropertyView } from '../PropertyView/PropertyView.model';
import { OpenHouseRsvp } from '../OpenHouseRsvp/OpenHouseRsvp.model';
import { User } from '../user/user.models';
import { USER_ROLE } from '../user/user.constants';
import { sendNotificationMessage } from '../notification/notification.utils';
import { sendActivityEmail } from '../../utils/activityEmail';
import config from '../../config';
import { Chat } from '../chat/chat.model';
import { Message } from '../message/message.model';
import { serializeMessage } from '../../socket/utils/serializeMessage';
import { getIO } from '../../socket/utils/io';
import { pushChatLists } from '../../socket/handlers/chatList.handlers';
// NEW FLOW: buyer activity tracking
import { recordBuyerActivity } from '../buyerActivity/buyerActivity.utils';
import { takeClearedComponentAges } from './properties.ages';



// The street field must not also hold the city/state/ZIP/country (same rule
// as the website form; see properties.address.ts).
const assertStreetOnly = (
  streetAddress: unknown,
  parts: { city?: string | null; state?: string | null; zipCode?: string | null },
) => {
  if (typeof streetAddress === 'string' && streetHasCityStateZip(streetAddress, parts)) {
    throw new AppError(httpStatus.BAD_REQUEST, STREET_ADDRESS_ONLY_MESSAGE);
  }
};

const createProperty = async (payload: IProperty) => {
  // Deletion state is never taken from the request.
  delete (payload as Partial<IProperty>).isDeleted;
  delete (payload as Partial<IProperty>).deletedAt;
  delete (payload as Partial<IProperty>).deletedBy;
  // A new listing has no price drop (a client can't fake one).
  delete (payload as Partial<IProperty>).oldListingPrice;
  delete (payload as Partial<IProperty>).priceDroppedAt;
  assertStreetOnly(payload.streetAddress, payload);
  // A blank age (null) is simply not saved; 0 means "New".
  takeClearedComponentAges(payload as unknown as Record<string, unknown>);
  const result = await Property.create(payload);
  if (!result) {
    throw new AppError(httpStatus.BAD_REQUEST, 'Property creation failed');
  }

  const admin = await User.GetAdminUser();

  const notificationPayload = {
    message: `A new property has been added`,
    description: ` A new property has been added from ${payload?.streetAddress}, ${payload?.city}, ${payload?.state}, ${payload?.zipCode}. Please review it and take appropriate action.`,
    userId: admin?._id?.toString()!,
    fcmToken: admin?.fcmToken,
    link: `/listings/${result._id}`,
  };

  sendNotificationMessage(notificationPayload);

  const address = propertyAddress(
    payload.streetAddress,
    payload.city,
    payload.state,
    payload.zipCode,
  );
  sendActivityEmail({
    to: admin?.email,
    userName: admin?.name,
    subject: 'New listing submitted for review',
    title: 'Listing Ready for Review',
    body: 'A seller submitted a new listing. Review it and approve or reject it.',
    detailLabel: 'Property',
    detailValue: address,
    // Admin email: the listing review page is on the admin dashboard.
    actionUrl: `${config.admin_dashboard_url}/listings/${result._id}`,
    actionLabel: 'Review Listing',
  });

  return result;
};

const getAllProperties = async (query: Record<string, unknown>) => {
  const propertyQuery = new QueryBuilder(Property.find(), query)
    .search(propertySearchableFields)
    .filter()
    .paginate()
    .sort()
    .fields();

  const data = await propertyQuery.modelQuery;
  const meta = await propertyQuery.countTotal();
  return { data, meta };
};

export const DELETED_TAB = 'Deleted';

const getAllPropertiesForDashboard = async (query: Record<string, unknown>) => {
  // "Deleted" tab: soft-deleted listings of any status. The explicit isDeleted
  // in each filter also makes meta.total right (countTotal uses
  // countDocuments, which the soft-delete hooks don't cover).
  const deletedTab = query.status === DELETED_TAB;
  const listQuery = { ...query };
  let baseQuery;
  if (deletedTab) {
    delete listQuery.status;
    // Newest deletions first; old records without deletedAt sort by updatedAt.
    if (!listQuery.sort) listQuery.sort = '-deletedAt,-updatedAt';
    baseQuery = Property.find({ isDeleted: true }).setOptions({ includeDeleted: true });
  } else {
    baseQuery = Property.find({ isDeleted: false });
  }

  const propertyQuery = new QueryBuilder(baseQuery.populate('seller'), listQuery)
    .search(propertySearchableFields)
    .filter()
    .paginate()
    .sort()
    .fields();

  const data = await propertyQuery.modelQuery;
  const meta = await propertyQuery.countTotal();

  const deletedCount = await Property.countDocuments({ isDeleted: true });

  const counts: { _id: string; count: number }[] = await Property.aggregate([
    { $match: { isDeleted: false } },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  const countMap: Record<string, number> = {};
  let all = 0;

  for (const c of counts) {
    countMap[c._id] = c.count;
    all += c.count;
  }

  const statusCounts: Record<string, number> = { all };
  for (const key of PROPERTY_STATUS) {
    const label = STATUS[key]; // "pending" -> "Pending"

    statusCounts[label] = countMap[label] || 0;
  }
  // Shown on every tab; the per-status counts above stay non-deleted only.
  statusCounts[DELETED_TAB] = deletedCount;

  return { data, meta, statusCounts };
};

const getPropertyTypeCounts = async () => {
  const counts: { _id: string; count: number }[] = await Property.aggregate([
    {
      $match: {
        isDeleted: false,
        status: { $in: [STATUS.active, STATUS.under_contact] },
      },
    },
    { $group: { _id: '$propertyType', count: { $sum: 1 } } },
  ]);

  const countMap: Record<string, number> = {};
  for (const { _id, count } of counts) {
    countMap[_id] = count;
  }

  return Object.fromEntries(
    PROPERTY_TYPES.map((propertyType) => [propertyType, countMap[propertyType] || 0]),
  ) as Record<(typeof PROPERTY_TYPES)[number], number>;
};


const getAllPropertiesForWeb = async (query: PropertySearchQuery) => {
  const page = Number(query.page) || 1;
  const limit = Number(query.limit) || 10;
  const skip = (page - 1) * limit;

  const counties = toArray(query.county);
  const propertyTypes = toArray(query.propertyType);
  const statuses = toArray(query.status) || [STATUS.active, STATUS.under_contact];

  // isDeleted is named because countDocuments isn't covered by the soft-delete
  // hooks: without it meta.total counts deleted listings the list hides.
  const matchStage: Record<string, unknown> = {
    isDeleted: false,
    status: { $in: statuses },
  };

  if (counties?.length) {
    matchStage.county = { $in: counties };
  }

  if (propertyTypes?.length) {
    matchStage.propertyType = { $in: propertyTypes };
  }

  if (query.minPrice || query.maxPrice) {
    matchStage.listingPrice = {};
    if (query.minPrice) {
      (matchStage.listingPrice as Record<string, number>).$gte = Number(query.minPrice);
    }
    if (query.maxPrice) {
      (matchStage.listingPrice as Record<string, number>).$lte = Number(query.maxPrice);
    }
  }

  if (query.searchTerm?.trim()) {
    const regex = new RegExp(query.searchTerm.trim(), 'i');
    matchStage.$or = [
      { streetAddress: regex },
      { city: regex },
      { state: regex },
      { zipCode: regex },
      { county: regex },
    ];
  }

  const hasGeo = query.lat && query.lng;

  if (hasGeo) {
    const pipeline: PipelineStage[] = [
      {
        $geoNear: {
          near: {
            type: 'Point',
            coordinates: [Number(query.lng), Number(query.lat)],
          },
          distanceField: 'distance',
          spherical: true,
          query: matchStage,
        },
      },
      {
        $facet: {
          data: [{ $skip: skip }, { $limit: limit }],
          totalCount: [{ $count: 'count' }],
        },
      },
    ];

    const result = await Property.aggregate(pipeline);
    const data = result[0]?.data || [];
    const total = result[0]?.totalCount[0]?.count || 0;

    return {
      data,
      meta: { page, limit, total, totalPage: Math.ceil(total / limit) },
    };
  }

  const sortMap: Record<string, Record<string, 1 | -1>> = {
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    lowest: { listingPrice: 1 },
    highest: { listingPrice: -1 },
  };
  const sort = sortMap[query.sortBy || 'newest'];

  const [data, total] = await Promise.all([
    Property.find(matchStage).sort(sort).skip(skip).limit(limit),
    Property.countDocuments(matchStage),
  ]);

  return {
    data,
    meta: { page, limit, total, totalPage: Math.ceil(total / limit) },
  };
};

const getPriceDroppedProperties = async (query: Record<string, unknown>) => {
  // Every property type; only publicly visible listings (the public list's
  // default statuses). isDeleted is named so meta.total (countDocuments,
  // which the soft-delete hook doesn't cover) skips deleted listings.
  const filter: FilterQuery<IProperty> = {
    isDeleted: false,
    oldListingPrice: { $ne: null },
    status: { $in: [STATUS.active, STATUS.under_contact] },
    $expr: { $gt: ['$oldListingPrice', '$listingPrice'] },
  } as FilterQuery<IProperty>;

  // Always rank by most recent reduction; ignore client sort (e.g. -createdAt).
  // status/isDeleted from the query would replace the rules above (filter()
  // merges query keys into the find), so they are dropped too.
  const restQuery = { ...query };
  delete restQuery.sort;
  delete restQuery.status;
  delete restQuery.isDeleted;

  const propertyQuery = new QueryBuilder(
    Property.find(filter).sort({ priceDroppedAt: -1, updatedAt: -1 }),
    restQuery,
  )
    .search(propertySearchableFields)
    .filter()
    .paginate()
    .fields();

  const data = await propertyQuery.modelQuery;
  const meta = await propertyQuery.countTotal();

  return { data, meta };
};


const getMyListingProperties = async (
  sellerId: string,
  query: Record<string, unknown>,
) => {
  const propertyQuery = new QueryBuilder(
    Property.find({ seller: sellerId }),
    query,
  )
    .search(propertySearchableFields)
    .filter()
    .paginate()
    .sort()
    .fields();

  const data = await propertyQuery.modelQuery;
  const meta = await propertyQuery.countTotal();

  const counts: { _id: string; count: number }[] = await Property.aggregate([
    { $match: { seller: new Types.ObjectId(sellerId), isDeleted: false } },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  const countMap: Record<string, number> = {};
  let all = 0;

  for (const c of counts) {
    countMap[c._id] = c.count;
    all += c.count;
  }

  const statusCounts: Record<string, number> = { all };
  for (const key of PROPERTY_STATUS) {
    const label = STATUS[key];
    statusCounts[key] = countMap[label] || 0;
  }

  return { data, meta, statusCounts };
};

// Admin roles also see deleted listings; everyone else (guests, users) gets
// 404 for them, as before.
const getPropertyById = async (id: string, viewerRole?: string) => {
  const result = await Property.findById(id)
    .setOptions({ includeDeleted: ADMIN_ROLES.includes(viewerRole ?? '') })
    .populate('seller');
  if (!result) {
    throw new AppError(httpStatus.NOT_FOUND, 'Property not found');
  }
  return result;
};

const getPropertiesBySeller = async (
  sellerId: string,
  query: Record<string, unknown>,
) => {
  const propertyQuery = new QueryBuilder(
    Property.find({
      seller: sellerId,
      status: { $nin: [STATUS.pending, STATUS.rejected] },
    }),
    query,
  )
    .search(propertySearchableFields)
    .filter()
    .paginate()
    .sort()
    .fields();

  const data = await propertyQuery.modelQuery;
  const meta = await propertyQuery.countTotal();

  return { data, meta };
};
const getPropertiesBySellerForDashboard = async (
  sellerId: string,
  query: Record<string, unknown>,
) => {
  const propertyQuery = new QueryBuilder(
    Property.find({
      seller: sellerId,
    }),
    query,
  )
    .search(propertySearchableFields)
    .filter()
    .paginate()
    .sort()
    .fields();

  const data = await propertyQuery.modelQuery;
  const meta = await propertyQuery.countTotal();

  return { data, meta };
};

// Seller-only status rules for PATCH /properties/:id. Sending the current
// status again is not a change and is always allowed.
// - Under Contract can only be set via POST /property-contracts, so the contract
//   details and admin alerts are always recorded.
// - Sold can only be set from Under Contract.
const assertSellerStatusChangeAllowed = (
  currentStatus: string,
  nextStatus?: string,
) => {
  if (!nextStatus || nextStatus === currentStatus) return;

  if (nextStatus === STATUS.under_contact) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      'To mark this property as Under Contract, use the Mark Under Contract form',
    );
  }

  if (nextStatus === STATUS.sold && currentStatus !== STATUS.under_contact) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      'A property can only be marked as Sold while it is Under Contract',
    );
  }
};

// Status changes an admin may make from the dashboard listing page.
const ADMIN_STATUS_TRANSITIONS: Record<string, string[]> = {
  [STATUS.active]: [STATUS.under_contact],
  [STATUS.under_contact]: [STATUS.active, STATUS.sold],
};

const ADMIN_STATUS_TRANSITION_TEXT =
  `${STATUS.active} → ${STATUS.under_contact}, ` +
  `${STATUS.under_contact} → ${STATUS.active}, ` +
  `${STATUS.under_contact} → ${STATUS.sold}`;

const assertAdminStatusChangeAllowed = (
  currentStatus: string,
  nextStatus?: string,
) => {
  if (typeof nextStatus !== 'string') return;

  if (nextStatus === currentStatus) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `This listing is already ${currentStatus}`,
    );
  }

  if (!(ADMIN_STATUS_TRANSITIONS[currentStatus] ?? []).includes(nextStatus)) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `Cannot change a listing from ${currentStatus} to ${nextStatus}. Allowed changes: ${ADMIN_STATUS_TRANSITION_TEXT}`,
    );
  }
};

const ADMIN_ROLES: string[] = [
  USER_ROLE.admin,
  USER_ROLE.super_admin,
  USER_ROLE.sub_admin,
];

// Fields PATCH /properties/:id never writes from the request body.
const PROTECTED_PROPERTY_FIELDS = [
  '_id',
  'seller',
  'approvedDate',
  'isDeleted',
  'deletedAt',
  'deletedBy',
  'totalViews',
  'totalSaved',
  'totalOffers',
  'totalRsvp',
  'createdAt',
  'updatedAt',
  // Price-drop fields are server-kept: updateProperty computes them from the
  // saved price (web, dashboard and app each sent something different).
  'oldListingPrice',
  'priceDroppedAt',
] as const;

const updateProperty = async (
  id: string,
  payload: Partial<IProperty>,
  removedFileUrls: string[] = [],
  actor: { userId?: string; role?: string } = {},
) => {

  const existing = await Property.findById(id);
  if (!existing) {
    throw new AppError(httpStatus.NOT_FOUND, 'Property not found');
  }

  // No edit may change ownership, approval or the server-kept counters,
  // whoever sends it (these used to pass straight through to the update).
  for (const field of PROTECTED_PROPERTY_FIELDS) {
    delete (payload as Record<string, unknown>)[field];
  }

  const isAdmin = ADMIN_ROLES.includes(actor.role ?? '');
  // Admins use this endpoint two ways: the dashboard's status action sends
  // ONLY { status } (admin status rules apply); the dashboard's Edit listing
  // form sends the full listing, where status is ignored so an edit never
  // changes it (the form echoes the current status back).
  const isAdminStatusChange =
    isAdmin &&
    typeof payload.status === 'string' &&
    Object.keys(payload).every((key) => key === 'status');

  if (isAdmin && !isAdminStatusChange) {
    delete payload.status;
  }

  if (isAdmin) {
    assertAdminStatusChangeAllowed(existing.status, payload.status);
  } else {
    if (existing.seller?.toString() !== actor.userId) {
      throw new AppError(
        httpStatus.FORBIDDEN,
        'You can only update your own property',
      );
    }
    assertSellerStatusChangeAllowed(existing.status, payload.status);
  }

  // Only when the street is being saved; parts not in the request come from
  // the stored listing.
  if (payload.streetAddress !== undefined) {
    assertStreetOnly(payload.streetAddress, {
      city: payload.city ?? existing.city,
      state: payload.state ?? existing.state,
      zipCode: payload.zipCode ?? existing.zipCode,
    });
  }

  const statusChanging =
    typeof payload.status === 'string' && payload.status !== existing.status;

  const previousPrice = existing.listingPrice;
  const nextPrice =
    payload.listingPrice === undefined ? previousPrice : Number(payload.listingPrice);
  const priceChanged =
    payload.listingPrice !== undefined &&
    Number.isFinite(nextPrice) &&
    nextPrice !== Number(previousPrice);
  const priceReduced =
    payload.listingPrice !== undefined &&
    Number.isFinite(nextPrice) &&
    nextPrice < Number(previousPrice);
  const isPublicListing =
    existing.status === STATUS.active || existing.status === STATUS.under_contact;

  // Price drops, the same for every client and property type: a lower price
  // records the saved price as oldListingPrice (web badge, strikethrough,
  // /properties/price-dropped); a price at or above oldListingPrice is no
  // longer a drop, so both drop fields are cleared. A raise that stays below
  // oldListingPrice keeps the drop.
  const unset: Record<string, 1> = {};
  const savedOldPrice =
    existing.oldListingPrice == null ? null : Number(existing.oldListingPrice);
  if (priceReduced) {
    payload.oldListingPrice = Number(previousPrice);
    payload.priceDroppedAt = new Date();
  } else if (priceChanged && savedOldPrice !== null && nextPrice >= savedOldPrice) {
    unset.oldListingPrice = 1;
    unset.priceDroppedAt = 1;
  }

  // A blank (null) Major Components age clears the stored age, so a seller
  // can go back from "New" (0) to no age.
  for (const field of takeClearedComponentAges(payload as Record<string, unknown>)) {
    unset[field] = 1;
  }
  // ARV sent as null (or "") removes it, so a seller can clear an ARV.
  const rawPayload = payload as Record<string, unknown>;
  if ('arv' in rawPayload && (rawPayload.arv === null || rawPayload.arv === '')) {
    delete rawPayload.arv;
    unset.arv = 1;
  }
  // Mongoose puts the plain fields in $set next to this $unset.
  const update = Object.keys(unset).length ? { ...payload, $unset: unset } : payload;

  // A status or price change only applies if nobody else changed it since it
  // was read above (e.g. two admins, or the seller's contract form), so the
  // drop is always computed from the price it replaces.
  const filter: Record<string, unknown> = { _id: id };
  if (statusChanging) filter.status = existing.status;
  if (priceChanged) filter.listingPrice = existing.listingPrice;
  const result = await Property.findOneAndUpdate(filter, update, {
    new: true,
    runValidators: true,
  });

  if (!result && priceChanged && !statusChanging) {
    throw new AppError(
      httpStatus.CONFLICT,
      "This listing's price was just changed by someone else. Reload and try again.",
    );
  }

  if (!result && statusChanging) {
    throw new AppError(
      httpStatus.CONFLICT,
      "This listing's status was just changed by someone else. Reload and try again.",
    );
  }

  if (result && removedFileUrls.length) {
    await deleteRemovedPropertyFiles(removedFileUrls);
  }

  if (result && priceChanged && isPublicListing) {
    const seller = result.seller
      ? await User.GetUserById(result.seller.toString())
      : null;
    void notifySubscribersOfPriceChange(
      result,
      seller?.name ?? 'Seller',
      previousPrice,
    ).catch((error) => {
      console.error('Failed to notify subscribers about price change:', error);
    });
  }

  // Users who saved the listing: email + in-app notification + push. Only while
  // the listing (after this update) is publicly visible. Fire-and-forget: it
  // logs its own errors and never fails or slows the seller's request.
  if (
    result &&
    priceChanged &&
    !result.isDeleted &&
    (result.status === STATUS.active || result.status === STATUS.under_contact)
  ) {
    void notifySaversOfPriceChange(result, previousPrice);
  }

  return result;
};

const deleteProperty = async (
  id: string,
  actor: { userId?: string; role?: string },
) => {
  const existing = await Property.findById(id);

  if (!existing) {
    throw new AppError(httpStatus.NOT_FOUND, 'Property not found');
  }

  const isAdmin = actor.role === USER_ROLE.admin;
  if (!isAdmin && existing.seller?.toString() !== actor.userId) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      'You can only delete your own property',
    );
  }

  // Status is kept: the dashboard's Deleted tab shows it as "Last status".
  const result = await Property.findByIdAndUpdate(
    id,
    { isDeleted: true, deletedAt: new Date(), deletedBy: isAdmin ? 'admin' : 'seller' },
    { new: true },
  );

  if (!result) {
    throw new AppError(httpStatus.NOT_FOUND, 'Property not found');
  }

  if (isAdmin) {
    const seller = await User.GetUserById(result.seller.toString());
    if (seller?._id) {
      void sendNotificationMessage({
        message: 'Deleted your listed property',
        description: `Your listed property from ${result.streetAddress}, ${result.city}, ${result.state}, ${result.zipCode} has been deleted by the admin.`,
        userId: seller._id.toString(),
        fcmToken: seller.fcmToken,
        link: '/properties-list',
      }).catch((error) => {
        console.error('Failed to notify seller about deleted property:', error);
      });
    }
  }

  return result;
};

// ======================================= admin services =======================================
const approveProperty = async (id: string) => {
  const result = await Property.findByIdAndUpdate(id, { status: STATUS.active, approvedDate: new Date() }, { new: true });
  if (!result) {
    throw new AppError(httpStatus.NOT_FOUND, 'Property not found');
  }

  const seller = await User.GetUserById(result.seller.toString());

  const notificationPayload = {
    message: `Approved your listed property`,
    description: `Your listed property from ${result?.streetAddress}, ${result?.city}, ${result?.state}, ${result?.zipCode} has been approved by the admin.`,
    userId: seller?._id?.toString()!,
    fcmToken: seller?.fcmToken,
    link: `/properties-list/${result._id}`,
  };

  sendNotificationMessage(notificationPayload);

  const address = propertyAddress(
    result.streetAddress,
    result.city,
    result.state,
    result.zipCode,
  );
  sendActivityEmail({
    to: seller?.email,
    userName: seller?.name,
    subject: 'Your listing is now Active',
    title: 'Listing Approved',
    body: 'Your listing has been approved and is now Active on BetterOffMarket.',
    detailLabel: 'Property',
    detailValue: address,
    actionUrl: `${config.client_Url}/properties-list/${result._id}`,
    actionLabel: 'View Listing',
  });

  // "New Property Matches Your Preferences" to matching area subscribers.
  // Fire-and-forget; logs its own errors.
  void notifySubscribersOfNewListing(result);

  return result;
}

const rejectProperty = async (id: string) => {

  const result = await Property.findByIdAndUpdate(id, { status: STATUS.rejected }, { new: true });

  if (!result) {
    throw new AppError(httpStatus.NOT_FOUND, 'Property not found');
  }

  const seller = await User.GetUserById(result.seller.toString());

  const notificationPayload = {
    message: `Rejected your listed property`,
    description: `Your listed property from ${result?.streetAddress}, ${result?.city}, ${result?.state}, ${result?.zipCode} has been rejected by the admin.`,
    userId: seller?._id?.toString()!,
    fcmToken: seller?.fcmToken,
    link: `/properties-list/${result._id}`,
  };

  sendNotificationMessage(notificationPayload);

  return result;
}

const increaseViewCount = async (id: string, viewerId?: string) => {
  const result = await Property.findByIdAndUpdate(id, { $inc: { totalViews: 1 } }, { new: true });
  if (!result) {
    throw new AppError(httpStatus.NOT_FOUND, 'Property not found');
  }

  PropertyView.create({
    property: id,
    seller: result.seller,
  }).catch((err) => {
    console.error('Failed to log property view:', err);
  });

  // NEW FLOW: buyer activity tracking (first view by a logged-in user; guests are not tracked)
  if (viewerId) {
    void recordBuyerActivity(viewerId, id, 'firstViewedAt', {
      sellerId: result.seller,
    });
  }

  return result;
}

const formatOpenHouseAddress = (property: IProperty) =>
  [property.streetAddress, property.city, [property.state, property.zipCode].filter(Boolean).join(' ')]
    .filter(Boolean)
    .join(', ');

const sendOpenHouseRsvpMessage = async (
  buyerId: string,
  sellerId: string,
  property: IProperty,
) => {
  let chat = await Chat.findOne({
    participants: { $all: [buyerId, sellerId], $size: 2 },
  });

  if (!chat) {
    chat = await Chat.create({
      status: 'accepted',
      participants: [buyerId, sellerId],
    });
  }

  const chatId = chat._id.toString();
  const address = formatOpenHouseAddress(property);
  const image = property.photos?.[0]?.trim();
  const propertyInfo = {
    _id: property._id,
    address,
    ...(image ? { image } : {}),
  };

  const message = await Message.create({
    chatId,
    senderId: buyerId,
    receiverId: sellerId,
    text: 'I plan to attend this open house.',
    images: [],
    propertyInfo,
  });

  await Chat.findByIdAndUpdate(chatId, { updatedAt: new Date() });

  const io = getIO();
  if (io) {
    // Each user's room reaches all their tabs/devices.
    io.to([buyerId, sellerId]).emit(`new-message::${chatId}`, serializeMessage(message));
    await pushChatLists(io, [buyerId, sellerId]);
  }
};

const increaseRSVPCount = async (propertyId: string, buyerId: string) => {
  if (!buyerId) {
    throw new AppError(httpStatus.UNAUTHORIZED, 'You are not authorized');
  }

  const property = await Property.findById(propertyId);
  if (!property) {
    throw new AppError(httpStatus.NOT_FOUND, 'Property not found');
  }

  const sellerId = property.seller?.toString();
  if (!sellerId) {
    throw new AppError(httpStatus.BAD_REQUEST, 'Listing has no seller');
  }

  if (sellerId === buyerId) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      'You cannot RSVP to your own open house',
    );
  }

  const existing = await OpenHouseRsvp.findOne({
    property: propertyId,
    buyer: buyerId,
  });
  if (existing) {
    // NEW FLOW: buyer activity tracking — use the original RSVP time ($min keeps the earliest)
    void recordBuyerActivity(buyerId, propertyId, 'firstRsvpAt', {
      sellerId,
      at: existing.createdAt,
    });
    return existing;
  }

  let rsvp;
  try {
    rsvp = await OpenHouseRsvp.create({
      property: propertyId,
      seller: sellerId,
      buyer: buyerId,
    });
  } catch (error: any) {
    if (error?.code === 11000) {
      const duplicate = await OpenHouseRsvp.findOne({
        property: propertyId,
        buyer: buyerId,
      });
      if (duplicate) return duplicate;
    }
    throw error;
  }

  // NEW FLOW: buyer activity tracking (first open-house RSVP)
  void recordBuyerActivity(buyerId, propertyId, 'firstRsvpAt', {
    sellerId,
    at: rsvp.createdAt,
  });

  await Property.findByIdAndUpdate(propertyId, { $inc: { totalRsvp: 1 } });

  void sendOpenHouseRsvpMessage(buyerId, sellerId, property).catch((error) => {
    console.error('Failed to send open house RSVP chat message:', error);
  });

  return rsvp;
};

const getMyOpenHouseRsvps = async (
  userId: string,
  role?: string | string[],
) => {
  const resolvedRole = Array.isArray(role) ? role[0] : role;
  const asBuyer = resolvedRole === 'buyer';

  const query = OpenHouseRsvp.find(
    asBuyer ? { buyer: userId } : { seller: userId },
  )
    .sort({ createdAt: -1 })
    .populate(
      'property',
      '_id streetAddress city state zipCode photos openHouse',
    );

  if (asBuyer) {
    query.populate('seller', '_id name profile');
  } else {
    query.populate('buyer', '_id name profile');
  }

  return query;
};

const getPropertyOpenHouseRsvps = async (propertyId: string, userId: string) => {
  const property = await Property.findById(propertyId).select('seller');
  if (!property) {
    throw new AppError(httpStatus.NOT_FOUND, 'Property not found');
  }

  if (property.seller?.toString() !== userId) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      'Only the property seller can view these RSVPs',
    );
  }

  const data = await OpenHouseRsvp.find({ property: propertyId })
    .sort({ createdAt: -1 })
    .populate('buyer', '_id name')
    .select('_id createdAt buyer');

  return data;
};

export const propertyService = {
  createProperty,
  getAllProperties,
  getAllPropertiesForDashboard,
  getPropertyTypeCounts,
  getAllPropertiesForWeb,
  getPriceDroppedProperties,
  getMyListingProperties,
  getPropertyById,
  getPropertiesBySeller,
  getPropertiesBySellerForDashboard,
  updateProperty,
  deleteProperty,
  approveProperty,
  rejectProperty,
  increaseViewCount,
  increaseRSVPCount,
  getMyOpenHouseRsvps,
  getPropertyOpenHouseRsvps,
};