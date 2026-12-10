"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.propertyService = exports.DELETED_TAB = void 0;
const http_status_1 = __importDefault(require("http-status"));
const AppError_1 = __importDefault(require("../../error/AppError"));
const QueryBuilder_1 = __importDefault(require("../../class/builder/QueryBuilder"));
const properties_constants_1 = require("./properties.constants");
const properties_models_1 = require("./properties.models");
const mongoose_1 = require("mongoose");
const properties_priceAlert_1 = require("./properties.priceAlert");
const properties_address_1 = require("./properties.address");
const properties_listingAlert_1 = require("./properties.listingAlert");
const properties_utils_1 = require("./properties.utils");
const properties_files_1 = require("./properties.files");
const PropertyView_model_1 = require("../PropertyView/PropertyView.model");
const OpenHouseRsvp_model_1 = require("../OpenHouseRsvp/OpenHouseRsvp.model");
const user_models_1 = require("../user/user.models");
const user_constants_1 = require("../user/user.constants");
const notification_utils_1 = require("../notification/notification.utils");
const activityEmail_1 = require("../../utils/activityEmail");
const config_1 = __importDefault(require("../../config"));
const chat_model_1 = require("../chat/chat.model");
const message_model_1 = require("../message/message.model");
const serializeMessage_1 = require("../../socket/utils/serializeMessage");
const io_1 = require("../../socket/utils/io");
const chatList_handlers_1 = require("../../socket/handlers/chatList.handlers");
// NEW FLOW: buyer activity tracking
const buyerActivity_utils_1 = require("../buyerActivity/buyerActivity.utils");
const properties_ages_1 = require("./properties.ages");
// The street field must not also hold the city/state/ZIP/country (same rule
// as the website form; see properties.address.ts).
const assertStreetOnly = (streetAddress, parts) => {
    if (typeof streetAddress === 'string' && (0, properties_address_1.streetHasCityStateZip)(streetAddress, parts)) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, properties_address_1.STREET_ADDRESS_ONLY_MESSAGE);
    }
};
const createProperty = (payload) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    // Deletion state is never taken from the request.
    delete payload.isDeleted;
    delete payload.deletedAt;
    delete payload.deletedBy;
    // A new listing has no price drop (a client can't fake one).
    delete payload.oldListingPrice;
    delete payload.priceDroppedAt;
    assertStreetOnly(payload.streetAddress, payload);
    // A blank age (null) is simply not saved; 0 means "New".
    (0, properties_ages_1.takeClearedComponentAges)(payload);
    const result = yield properties_models_1.Property.create(payload);
    if (!result) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'Property creation failed');
    }
    const admin = yield user_models_1.User.GetAdminUser();
    const notificationPayload = {
        message: `A new property has been added`,
        description: ` A new property has been added from ${payload === null || payload === void 0 ? void 0 : payload.streetAddress}, ${payload === null || payload === void 0 ? void 0 : payload.city}, ${payload === null || payload === void 0 ? void 0 : payload.state}, ${payload === null || payload === void 0 ? void 0 : payload.zipCode}. Please review it and take appropriate action.`,
        userId: (_a = admin === null || admin === void 0 ? void 0 : admin._id) === null || _a === void 0 ? void 0 : _a.toString(),
        fcmToken: admin === null || admin === void 0 ? void 0 : admin.fcmToken,
        link: `/listings/${result._id}`,
    };
    (0, notification_utils_1.sendNotificationMessage)(notificationPayload);
    const address = (0, properties_utils_1.propertyAddress)(payload.streetAddress, payload.city, payload.state, payload.zipCode);
    (0, activityEmail_1.sendActivityEmail)({
        to: admin === null || admin === void 0 ? void 0 : admin.email,
        userName: admin === null || admin === void 0 ? void 0 : admin.name,
        subject: 'New listing submitted for review',
        title: 'Listing Ready for Review',
        body: 'A seller submitted a new listing. Review it and approve or reject it.',
        detailLabel: 'Property',
        detailValue: address,
        // Admin email: the listing review page is on the admin dashboard.
        actionUrl: `${config_1.default.admin_dashboard_url}/listings/${result._id}`,
        actionLabel: 'Review Listing',
    });
    return result;
});
const getAllProperties = (query) => __awaiter(void 0, void 0, void 0, function* () {
    const propertyQuery = new QueryBuilder_1.default(properties_models_1.Property.find(), query)
        .search(properties_constants_1.propertySearchableFields)
        .filter()
        .paginate()
        .sort()
        .fields();
    const data = yield propertyQuery.modelQuery;
    const meta = yield propertyQuery.countTotal();
    return { data, meta };
});
exports.DELETED_TAB = 'Deleted';
const getAllPropertiesForDashboard = (query) => __awaiter(void 0, void 0, void 0, function* () {
    // "Deleted" tab: soft-deleted listings of any status. The explicit isDeleted
    // in each filter also makes meta.total right (countTotal uses
    // countDocuments, which the soft-delete hooks don't cover).
    const deletedTab = query.status === exports.DELETED_TAB;
    const listQuery = Object.assign({}, query);
    let baseQuery;
    if (deletedTab) {
        delete listQuery.status;
        // Newest deletions first; old records without deletedAt sort by updatedAt.
        if (!listQuery.sort)
            listQuery.sort = '-deletedAt,-updatedAt';
        baseQuery = properties_models_1.Property.find({ isDeleted: true }).setOptions({ includeDeleted: true });
    }
    else {
        baseQuery = properties_models_1.Property.find({ isDeleted: false });
    }
    const propertyQuery = new QueryBuilder_1.default(baseQuery.populate('seller'), listQuery)
        .search(properties_constants_1.propertySearchableFields)
        .filter()
        .paginate()
        .sort()
        .fields();
    const data = yield propertyQuery.modelQuery;
    const meta = yield propertyQuery.countTotal();
    const deletedCount = yield properties_models_1.Property.countDocuments({ isDeleted: true });
    const counts = yield properties_models_1.Property.aggregate([
        { $match: { isDeleted: false } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
    ]);
    const countMap = {};
    let all = 0;
    for (const c of counts) {
        countMap[c._id] = c.count;
        all += c.count;
    }
    const statusCounts = { all };
    for (const key of properties_constants_1.PROPERTY_STATUS) {
        const label = properties_constants_1.STATUS[key]; // "pending" -> "Pending"
        statusCounts[label] = countMap[label] || 0;
    }
    // Shown on every tab; the per-status counts above stay non-deleted only.
    statusCounts[exports.DELETED_TAB] = deletedCount;
    return { data, meta, statusCounts };
});
const getPropertyTypeCounts = () => __awaiter(void 0, void 0, void 0, function* () {
    const counts = yield properties_models_1.Property.aggregate([
        {
            $match: {
                isDeleted: false,
                status: { $in: [properties_constants_1.STATUS.active, properties_constants_1.STATUS.under_contact] },
            },
        },
        { $group: { _id: '$propertyType', count: { $sum: 1 } } },
    ]);
    const countMap = {};
    for (const { _id, count } of counts) {
        countMap[_id] = count;
    }
    return Object.fromEntries(properties_constants_1.PROPERTY_TYPES.map((propertyType) => [propertyType, countMap[propertyType] || 0]));
});
const getAllPropertiesForWeb = (query) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c, _d;
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 10;
    const skip = (page - 1) * limit;
    const counties = (0, properties_utils_1.toArray)(query.county);
    const propertyTypes = (0, properties_utils_1.toArray)(query.propertyType);
    const statuses = (0, properties_utils_1.toArray)(query.status) || [properties_constants_1.STATUS.active, properties_constants_1.STATUS.under_contact];
    const matchStage = {
        status: { $in: statuses },
    };
    if (counties === null || counties === void 0 ? void 0 : counties.length) {
        matchStage.county = { $in: counties };
    }
    if (propertyTypes === null || propertyTypes === void 0 ? void 0 : propertyTypes.length) {
        matchStage.propertyType = { $in: propertyTypes };
    }
    if (query.minPrice || query.maxPrice) {
        matchStage.listingPrice = {};
        if (query.minPrice) {
            matchStage.listingPrice.$gte = Number(query.minPrice);
        }
        if (query.maxPrice) {
            matchStage.listingPrice.$lte = Number(query.maxPrice);
        }
    }
    if ((_a = query.searchTerm) === null || _a === void 0 ? void 0 : _a.trim()) {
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
        const pipeline = [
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
        const result = yield properties_models_1.Property.aggregate(pipeline);
        const data = ((_b = result[0]) === null || _b === void 0 ? void 0 : _b.data) || [];
        const total = ((_d = (_c = result[0]) === null || _c === void 0 ? void 0 : _c.totalCount[0]) === null || _d === void 0 ? void 0 : _d.count) || 0;
        return {
            data,
            meta: { page, limit, total, totalPage: Math.ceil(total / limit) },
        };
    }
    const sortMap = {
        newest: { createdAt: -1 },
        oldest: { createdAt: 1 },
        lowest: { listingPrice: 1 },
        highest: { listingPrice: -1 },
    };
    const sort = sortMap[query.sortBy || 'newest'];
    const [data, total] = yield Promise.all([
        properties_models_1.Property.find(matchStage).sort(sort).skip(skip).limit(limit),
        properties_models_1.Property.countDocuments(matchStage),
    ]);
    return {
        data,
        meta: { page, limit, total, totalPage: Math.ceil(total / limit) },
    };
});
const getPriceDroppedProperties = (query) => __awaiter(void 0, void 0, void 0, function* () {
    // Every property type; only publicly visible listings (the public list's
    // default statuses). isDeleted is named so meta.total (countDocuments,
    // which the soft-delete hook doesn't cover) skips deleted listings.
    const filter = {
        isDeleted: false,
        oldListingPrice: { $ne: null },
        status: { $in: [properties_constants_1.STATUS.active, properties_constants_1.STATUS.under_contact] },
        $expr: { $gt: ['$oldListingPrice', '$listingPrice'] },
    };
    // Always rank by most recent reduction; ignore client sort (e.g. -createdAt).
    // status/isDeleted from the query would replace the rules above (filter()
    // merges query keys into the find), so they are dropped too.
    const restQuery = Object.assign({}, query);
    delete restQuery.sort;
    delete restQuery.status;
    delete restQuery.isDeleted;
    const propertyQuery = new QueryBuilder_1.default(properties_models_1.Property.find(filter).sort({ priceDroppedAt: -1, updatedAt: -1 }), restQuery)
        .search(properties_constants_1.propertySearchableFields)
        .filter()
        .paginate()
        .fields();
    const data = yield propertyQuery.modelQuery;
    const meta = yield propertyQuery.countTotal();
    return { data, meta };
});
const getMyListingProperties = (sellerId, query) => __awaiter(void 0, void 0, void 0, function* () {
    const propertyQuery = new QueryBuilder_1.default(properties_models_1.Property.find({ seller: sellerId }), query)
        .search(properties_constants_1.propertySearchableFields)
        .filter()
        .paginate()
        .sort()
        .fields();
    const data = yield propertyQuery.modelQuery;
    const meta = yield propertyQuery.countTotal();
    const counts = yield properties_models_1.Property.aggregate([
        { $match: { seller: new mongoose_1.Types.ObjectId(sellerId), isDeleted: false } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
    ]);
    const countMap = {};
    let all = 0;
    for (const c of counts) {
        countMap[c._id] = c.count;
        all += c.count;
    }
    const statusCounts = { all };
    for (const key of properties_constants_1.PROPERTY_STATUS) {
        const label = properties_constants_1.STATUS[key];
        statusCounts[key] = countMap[label] || 0;
    }
    return { data, meta, statusCounts };
});
// Admin roles also see deleted listings; everyone else (guests, users) gets
// 404 for them, as before.
const getPropertyById = (id, viewerRole) => __awaiter(void 0, void 0, void 0, function* () {
    const result = yield properties_models_1.Property.findById(id)
        .setOptions({ includeDeleted: ADMIN_ROLES.includes(viewerRole !== null && viewerRole !== void 0 ? viewerRole : '') })
        .populate('seller');
    if (!result) {
        throw new AppError_1.default(http_status_1.default.NOT_FOUND, 'Property not found');
    }
    return result;
});
const getPropertiesBySeller = (sellerId, query) => __awaiter(void 0, void 0, void 0, function* () {
    const propertyQuery = new QueryBuilder_1.default(properties_models_1.Property.find({
        seller: sellerId,
        status: { $nin: [properties_constants_1.STATUS.pending, properties_constants_1.STATUS.rejected] },
    }), query)
        .search(properties_constants_1.propertySearchableFields)
        .filter()
        .paginate()
        .sort()
        .fields();
    const data = yield propertyQuery.modelQuery;
    const meta = yield propertyQuery.countTotal();
    return { data, meta };
});
const getPropertiesBySellerForDashboard = (sellerId, query) => __awaiter(void 0, void 0, void 0, function* () {
    const propertyQuery = new QueryBuilder_1.default(properties_models_1.Property.find({
        seller: sellerId,
    }), query)
        .search(properties_constants_1.propertySearchableFields)
        .filter()
        .paginate()
        .sort()
        .fields();
    const data = yield propertyQuery.modelQuery;
    const meta = yield propertyQuery.countTotal();
    return { data, meta };
});
// Seller-only status rules for PATCH /properties/:id. Sending the current
// status again is not a change and is always allowed.
// - Under Contract can only be set via POST /property-contracts, so the contract
//   details and admin alerts are always recorded.
// - Sold can only be set from Under Contract.
const assertSellerStatusChangeAllowed = (currentStatus, nextStatus) => {
    if (!nextStatus || nextStatus === currentStatus)
        return;
    if (nextStatus === properties_constants_1.STATUS.under_contact) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'To mark this property as Under Contract, use the Mark Under Contract form');
    }
    if (nextStatus === properties_constants_1.STATUS.sold && currentStatus !== properties_constants_1.STATUS.under_contact) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'A property can only be marked as Sold while it is Under Contract');
    }
};
// Status changes an admin may make from the dashboard listing page.
const ADMIN_STATUS_TRANSITIONS = {
    [properties_constants_1.STATUS.active]: [properties_constants_1.STATUS.under_contact],
    [properties_constants_1.STATUS.under_contact]: [properties_constants_1.STATUS.active, properties_constants_1.STATUS.sold],
};
const ADMIN_STATUS_TRANSITION_TEXT = `${properties_constants_1.STATUS.active} → ${properties_constants_1.STATUS.under_contact}, ` +
    `${properties_constants_1.STATUS.under_contact} → ${properties_constants_1.STATUS.active}, ` +
    `${properties_constants_1.STATUS.under_contact} → ${properties_constants_1.STATUS.sold}`;
const assertAdminStatusChangeAllowed = (currentStatus, nextStatus) => {
    var _a;
    if (typeof nextStatus !== 'string')
        return;
    if (nextStatus === currentStatus) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, `This listing is already ${currentStatus}`);
    }
    if (!((_a = ADMIN_STATUS_TRANSITIONS[currentStatus]) !== null && _a !== void 0 ? _a : []).includes(nextStatus)) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, `Cannot change a listing from ${currentStatus} to ${nextStatus}. Allowed changes: ${ADMIN_STATUS_TRANSITION_TEXT}`);
    }
};
const ADMIN_ROLES = [
    user_constants_1.USER_ROLE.admin,
    user_constants_1.USER_ROLE.super_admin,
    user_constants_1.USER_ROLE.sub_admin,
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
];
const updateProperty = (id_1, payload_1, ...args_1) => __awaiter(void 0, [id_1, payload_1, ...args_1], void 0, function* (id, payload, removedFileUrls = [], actor = {}) {
    var _a, _b, _c, _d, _e, _f;
    const existing = yield properties_models_1.Property.findById(id);
    if (!existing) {
        throw new AppError_1.default(http_status_1.default.NOT_FOUND, 'Property not found');
    }
    // No edit may change ownership, approval or the server-kept counters,
    // whoever sends it (these used to pass straight through to the update).
    for (const field of PROTECTED_PROPERTY_FIELDS) {
        delete payload[field];
    }
    const isAdmin = ADMIN_ROLES.includes((_a = actor.role) !== null && _a !== void 0 ? _a : '');
    // Admins use this endpoint two ways: the dashboard's status action sends
    // ONLY { status } (admin status rules apply); the dashboard's Edit listing
    // form sends the full listing, where status is ignored so an edit never
    // changes it (the form echoes the current status back).
    const isAdminStatusChange = isAdmin &&
        typeof payload.status === 'string' &&
        Object.keys(payload).every((key) => key === 'status');
    if (isAdmin && !isAdminStatusChange) {
        delete payload.status;
    }
    if (isAdmin) {
        assertAdminStatusChangeAllowed(existing.status, payload.status);
    }
    else {
        if (((_b = existing.seller) === null || _b === void 0 ? void 0 : _b.toString()) !== actor.userId) {
            throw new AppError_1.default(http_status_1.default.FORBIDDEN, 'You can only update your own property');
        }
        assertSellerStatusChangeAllowed(existing.status, payload.status);
    }
    // Only when the street is being saved; parts not in the request come from
    // the stored listing.
    if (payload.streetAddress !== undefined) {
        assertStreetOnly(payload.streetAddress, {
            city: (_c = payload.city) !== null && _c !== void 0 ? _c : existing.city,
            state: (_d = payload.state) !== null && _d !== void 0 ? _d : existing.state,
            zipCode: (_e = payload.zipCode) !== null && _e !== void 0 ? _e : existing.zipCode,
        });
    }
    const statusChanging = typeof payload.status === 'string' && payload.status !== existing.status;
    const previousPrice = existing.listingPrice;
    const nextPrice = payload.listingPrice === undefined ? previousPrice : Number(payload.listingPrice);
    const priceChanged = payload.listingPrice !== undefined &&
        Number.isFinite(nextPrice) &&
        nextPrice !== Number(previousPrice);
    const priceReduced = payload.listingPrice !== undefined &&
        Number.isFinite(nextPrice) &&
        nextPrice < Number(previousPrice);
    const isPublicListing = existing.status === properties_constants_1.STATUS.active || existing.status === properties_constants_1.STATUS.under_contact;
    // Price drops, the same for every client and property type: a lower price
    // records the saved price as oldListingPrice (web badge, strikethrough,
    // /properties/price-dropped); a price at or above oldListingPrice is no
    // longer a drop, so both drop fields are cleared. A raise that stays below
    // oldListingPrice keeps the drop.
    const unset = {};
    const savedOldPrice = existing.oldListingPrice == null ? null : Number(existing.oldListingPrice);
    if (priceReduced) {
        payload.oldListingPrice = Number(previousPrice);
        payload.priceDroppedAt = new Date();
    }
    else if (priceChanged && savedOldPrice !== null && nextPrice >= savedOldPrice) {
        unset.oldListingPrice = 1;
        unset.priceDroppedAt = 1;
    }
    // A blank (null) Major Components age clears the stored age, so a seller
    // can go back from "New" (0) to no age.
    for (const field of (0, properties_ages_1.takeClearedComponentAges)(payload)) {
        unset[field] = 1;
    }
    // Mongoose puts the plain fields in $set next to this $unset.
    const update = Object.keys(unset).length ? Object.assign(Object.assign({}, payload), { $unset: unset }) : payload;
    // A status or price change only applies if nobody else changed it since it
    // was read above (e.g. two admins, or the seller's contract form), so the
    // drop is always computed from the price it replaces.
    const filter = { _id: id };
    if (statusChanging)
        filter.status = existing.status;
    if (priceChanged)
        filter.listingPrice = existing.listingPrice;
    const result = yield properties_models_1.Property.findOneAndUpdate(filter, update, {
        new: true,
        runValidators: true,
    });
    if (!result && priceChanged && !statusChanging) {
        throw new AppError_1.default(http_status_1.default.CONFLICT, "This listing's price was just changed by someone else. Reload and try again.");
    }
    if (!result && statusChanging) {
        throw new AppError_1.default(http_status_1.default.CONFLICT, "This listing's status was just changed by someone else. Reload and try again.");
    }
    if (result && removedFileUrls.length) {
        yield (0, properties_files_1.deleteRemovedPropertyFiles)(removedFileUrls);
    }
    if (result && priceChanged && isPublicListing) {
        const seller = result.seller
            ? yield user_models_1.User.GetUserById(result.seller.toString())
            : null;
        void (0, properties_utils_1.notifySubscribersOfPriceChange)(result, (_f = seller === null || seller === void 0 ? void 0 : seller.name) !== null && _f !== void 0 ? _f : 'Seller', previousPrice).catch((error) => {
            console.error('Failed to notify subscribers about price change:', error);
        });
    }
    // Users who saved the listing: email + in-app notification + push. Only while
    // the listing (after this update) is publicly visible. Fire-and-forget: it
    // logs its own errors and never fails or slows the seller's request.
    if (result &&
        priceChanged &&
        !result.isDeleted &&
        (result.status === properties_constants_1.STATUS.active || result.status === properties_constants_1.STATUS.under_contact)) {
        void (0, properties_priceAlert_1.notifySaversOfPriceChange)(result, previousPrice);
    }
    return result;
});
const deleteProperty = (id, actor) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const existing = yield properties_models_1.Property.findById(id);
    if (!existing) {
        throw new AppError_1.default(http_status_1.default.NOT_FOUND, 'Property not found');
    }
    const isAdmin = actor.role === user_constants_1.USER_ROLE.admin;
    if (!isAdmin && ((_a = existing.seller) === null || _a === void 0 ? void 0 : _a.toString()) !== actor.userId) {
        throw new AppError_1.default(http_status_1.default.FORBIDDEN, 'You can only delete your own property');
    }
    // Status is kept: the dashboard's Deleted tab shows it as "Last status".
    const result = yield properties_models_1.Property.findByIdAndUpdate(id, { isDeleted: true, deletedAt: new Date(), deletedBy: isAdmin ? 'admin' : 'seller' }, { new: true });
    if (!result) {
        throw new AppError_1.default(http_status_1.default.NOT_FOUND, 'Property not found');
    }
    if (isAdmin) {
        const seller = yield user_models_1.User.GetUserById(result.seller.toString());
        if (seller === null || seller === void 0 ? void 0 : seller._id) {
            void (0, notification_utils_1.sendNotificationMessage)({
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
});
// ======================================= admin services =======================================
const approveProperty = (id) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const result = yield properties_models_1.Property.findByIdAndUpdate(id, { status: properties_constants_1.STATUS.active, approvedDate: new Date() }, { new: true });
    if (!result) {
        throw new AppError_1.default(http_status_1.default.NOT_FOUND, 'Property not found');
    }
    const seller = yield user_models_1.User.GetUserById(result.seller.toString());
    const notificationPayload = {
        message: `Approved your listed property`,
        description: `Your listed property from ${result === null || result === void 0 ? void 0 : result.streetAddress}, ${result === null || result === void 0 ? void 0 : result.city}, ${result === null || result === void 0 ? void 0 : result.state}, ${result === null || result === void 0 ? void 0 : result.zipCode} has been approved by the admin.`,
        userId: (_a = seller === null || seller === void 0 ? void 0 : seller._id) === null || _a === void 0 ? void 0 : _a.toString(),
        fcmToken: seller === null || seller === void 0 ? void 0 : seller.fcmToken,
        link: `/properties-list/${result._id}`,
    };
    (0, notification_utils_1.sendNotificationMessage)(notificationPayload);
    const address = (0, properties_utils_1.propertyAddress)(result.streetAddress, result.city, result.state, result.zipCode);
    (0, activityEmail_1.sendActivityEmail)({
        to: seller === null || seller === void 0 ? void 0 : seller.email,
        userName: seller === null || seller === void 0 ? void 0 : seller.name,
        subject: 'Your listing is now Active',
        title: 'Listing Approved',
        body: 'Your listing has been approved and is now Active on BetterOffMarket.',
        detailLabel: 'Property',
        detailValue: address,
        actionUrl: `${config_1.default.client_Url}/properties-list/${result._id}`,
        actionLabel: 'View Listing',
    });
    // "New Property Matches Your Preferences" to matching area subscribers.
    // Fire-and-forget; logs its own errors.
    void (0, properties_listingAlert_1.notifySubscribersOfNewListing)(result);
    return result;
});
const rejectProperty = (id) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const result = yield properties_models_1.Property.findByIdAndUpdate(id, { status: properties_constants_1.STATUS.rejected }, { new: true });
    if (!result) {
        throw new AppError_1.default(http_status_1.default.NOT_FOUND, 'Property not found');
    }
    const seller = yield user_models_1.User.GetUserById(result.seller.toString());
    const notificationPayload = {
        message: `Rejected your listed property`,
        description: `Your listed property from ${result === null || result === void 0 ? void 0 : result.streetAddress}, ${result === null || result === void 0 ? void 0 : result.city}, ${result === null || result === void 0 ? void 0 : result.state}, ${result === null || result === void 0 ? void 0 : result.zipCode} has been rejected by the admin.`,
        userId: (_a = seller === null || seller === void 0 ? void 0 : seller._id) === null || _a === void 0 ? void 0 : _a.toString(),
        fcmToken: seller === null || seller === void 0 ? void 0 : seller.fcmToken,
        link: `/properties-list/${result._id}`,
    };
    (0, notification_utils_1.sendNotificationMessage)(notificationPayload);
    return result;
});
const increaseViewCount = (id, viewerId) => __awaiter(void 0, void 0, void 0, function* () {
    const result = yield properties_models_1.Property.findByIdAndUpdate(id, { $inc: { totalViews: 1 } }, { new: true });
    if (!result) {
        throw new AppError_1.default(http_status_1.default.NOT_FOUND, 'Property not found');
    }
    PropertyView_model_1.PropertyView.create({
        property: id,
        seller: result.seller,
    }).catch((err) => {
        console.error('Failed to log property view:', err);
    });
    // NEW FLOW: buyer activity tracking (first view by a logged-in user; guests are not tracked)
    if (viewerId) {
        void (0, buyerActivity_utils_1.recordBuyerActivity)(viewerId, id, 'firstViewedAt', {
            sellerId: result.seller,
        });
    }
    return result;
});
const formatOpenHouseAddress = (property) => [property.streetAddress, property.city, [property.state, property.zipCode].filter(Boolean).join(' ')]
    .filter(Boolean)
    .join(', ');
const sendOpenHouseRsvpMessage = (buyerId, sellerId, property) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b;
    let chat = yield chat_model_1.Chat.findOne({
        participants: { $all: [buyerId, sellerId], $size: 2 },
    });
    if (!chat) {
        chat = yield chat_model_1.Chat.create({
            status: 'accepted',
            participants: [buyerId, sellerId],
        });
    }
    const chatId = chat._id.toString();
    const address = formatOpenHouseAddress(property);
    const image = (_b = (_a = property.photos) === null || _a === void 0 ? void 0 : _a[0]) === null || _b === void 0 ? void 0 : _b.trim();
    const propertyInfo = Object.assign({ _id: property._id, address }, (image ? { image } : {}));
    const message = yield message_model_1.Message.create({
        chatId,
        senderId: buyerId,
        receiverId: sellerId,
        text: 'I plan to attend this open house.',
        images: [],
        propertyInfo,
    });
    yield chat_model_1.Chat.findByIdAndUpdate(chatId, { updatedAt: new Date() });
    const io = (0, io_1.getIO)();
    if (io) {
        // Each user's room reaches all their tabs/devices.
        io.to([buyerId, sellerId]).emit(`new-message::${chatId}`, (0, serializeMessage_1.serializeMessage)(message));
        yield (0, chatList_handlers_1.pushChatLists)(io, [buyerId, sellerId]);
    }
});
const increaseRSVPCount = (propertyId, buyerId) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    if (!buyerId) {
        throw new AppError_1.default(http_status_1.default.UNAUTHORIZED, 'You are not authorized');
    }
    const property = yield properties_models_1.Property.findById(propertyId);
    if (!property) {
        throw new AppError_1.default(http_status_1.default.NOT_FOUND, 'Property not found');
    }
    const sellerId = (_a = property.seller) === null || _a === void 0 ? void 0 : _a.toString();
    if (!sellerId) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'Listing has no seller');
    }
    if (sellerId === buyerId) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'You cannot RSVP to your own open house');
    }
    const existing = yield OpenHouseRsvp_model_1.OpenHouseRsvp.findOne({
        property: propertyId,
        buyer: buyerId,
    });
    if (existing) {
        // NEW FLOW: buyer activity tracking — use the original RSVP time ($min keeps the earliest)
        void (0, buyerActivity_utils_1.recordBuyerActivity)(buyerId, propertyId, 'firstRsvpAt', {
            sellerId,
            at: existing.createdAt,
        });
        return existing;
    }
    let rsvp;
    try {
        rsvp = yield OpenHouseRsvp_model_1.OpenHouseRsvp.create({
            property: propertyId,
            seller: sellerId,
            buyer: buyerId,
        });
    }
    catch (error) {
        if ((error === null || error === void 0 ? void 0 : error.code) === 11000) {
            const duplicate = yield OpenHouseRsvp_model_1.OpenHouseRsvp.findOne({
                property: propertyId,
                buyer: buyerId,
            });
            if (duplicate)
                return duplicate;
        }
        throw error;
    }
    // NEW FLOW: buyer activity tracking (first open-house RSVP)
    void (0, buyerActivity_utils_1.recordBuyerActivity)(buyerId, propertyId, 'firstRsvpAt', {
        sellerId,
        at: rsvp.createdAt,
    });
    yield properties_models_1.Property.findByIdAndUpdate(propertyId, { $inc: { totalRsvp: 1 } });
    void sendOpenHouseRsvpMessage(buyerId, sellerId, property).catch((error) => {
        console.error('Failed to send open house RSVP chat message:', error);
    });
    return rsvp;
});
const getMyOpenHouseRsvps = (userId, role) => __awaiter(void 0, void 0, void 0, function* () {
    const resolvedRole = Array.isArray(role) ? role[0] : role;
    const asBuyer = resolvedRole === 'buyer';
    const query = OpenHouseRsvp_model_1.OpenHouseRsvp.find(asBuyer ? { buyer: userId } : { seller: userId })
        .sort({ createdAt: -1 })
        .populate('property', '_id streetAddress city state zipCode photos openHouse');
    if (asBuyer) {
        query.populate('seller', '_id name profile');
    }
    else {
        query.populate('buyer', '_id name profile');
    }
    return query;
});
const getPropertyOpenHouseRsvps = (propertyId, userId) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const property = yield properties_models_1.Property.findById(propertyId).select('seller');
    if (!property) {
        throw new AppError_1.default(http_status_1.default.NOT_FOUND, 'Property not found');
    }
    if (((_a = property.seller) === null || _a === void 0 ? void 0 : _a.toString()) !== userId) {
        throw new AppError_1.default(http_status_1.default.FORBIDDEN, 'Only the property seller can view these RSVPs');
    }
    const data = yield OpenHouseRsvp_model_1.OpenHouseRsvp.find({ property: propertyId })
        .sort({ createdAt: -1 })
        .populate('buyer', '_id name')
        .select('_id createdAt buyer');
    return data;
});
exports.propertyService = {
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
