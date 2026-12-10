"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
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
exports.propertyContractService = void 0;
const http_status_1 = __importDefault(require("http-status"));
const mongoose_1 = __importStar(require("mongoose"));
const AppError_1 = __importDefault(require("../../error/AppError"));
const properties_models_1 = require("../properties/properties.models");
const properties_constants_1 = require("../properties/properties.constants");
const user_models_1 = require("../user/user.models");
// NEW FLOW: contract details from accepted offers + buyer activity
const offer_models_1 = require("../offer/offer.models");
const offer_constants_1 = require("../offer/offer.constants");
const buyerActivity_models_1 = require("../buyerActivity/buyerActivity.models");
const buyerActivity_constants_1 = require("../buyerActivity/buyerActivity.constants");
const propertyContract_models_1 = require("./propertyContract.models");
const propertyContract_constants_1 = require("./propertyContract.constants");
const propertyContract_utils_1 = require("./propertyContract.utils");
const BLOCKED_STATUS_MESSAGES = {
    [properties_constants_1.STATUS.under_contact]: 'This property is already Under Contract',
    [properties_constants_1.STATUS.sold]: 'This property has already been sold',
    [properties_constants_1.STATUS.rejected]: 'A rejected listing cannot be marked as Under Contract',
};
const createPropertyContract = (sellerId, payload) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c, _d;
    // validateRequest only checks the body, so normalize it here.
    const propertyId = (0, propertyContract_utils_1.cleanOptionalString)(payload === null || payload === void 0 ? void 0 : payload.propertyId);
    if (!(0, propertyContract_utils_1.isObjectIdString)(propertyId)) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'propertyId is not a valid id');
    }
    const buyerName = (0, propertyContract_utils_1.cleanOptionalString)(payload.buyerName);
    const titleCompany = (0, propertyContract_utils_1.cleanOptionalString)(payload.titleCompany);
    const closingDateInput = (0, propertyContract_utils_1.cleanOptionalString)(payload.closingDate);
    const closingDate = closingDateInput ? (0, propertyContract_utils_1.parseDateOnly)(closingDateInput) : null;
    if (closingDateInput && !closingDate) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'Anticipated closing date must be a valid date (YYYY-MM-DD)');
    }
    // NEW FLOW: required answer + certification, and the optional accepted offer.
    const buyerContactSource = (0, propertyContract_utils_1.cleanOptionalString)(payload.buyerContactSource);
    if (!buyerContactSource || !propertyContract_constants_1.BUYER_CONTACT_SOURCES.includes(buyerContactSource)) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, propertyContract_constants_1.BUYER_CONTACT_SOURCE_REQUIRED_MESSAGE);
    }
    if (payload.certified !== true) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, propertyContract_constants_1.CERTIFICATION_REQUIRED_MESSAGE);
    }
    const offerId = (0, propertyContract_utils_1.cleanOptionalString)(payload.offerId);
    if (offerId && !(0, propertyContract_utils_1.isObjectIdString)(offerId)) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'offerId is not a valid id');
    }
    // NEW FLOW: contract details submitted from an accepted offer.
    let offer = null;
    if (offerId) {
        // Offer has no findOne soft-delete hook, so check isDeleted here.
        const found = yield offer_models_1.Offer.findById(offerId).lean();
        if (!found || found.isDeleted) {
            throw new AppError_1.default(http_status_1.default.NOT_FOUND, 'Offer not found');
        }
        if (((_a = found.seller) === null || _a === void 0 ? void 0 : _a.toString()) !== sellerId) {
            throw new AppError_1.default(http_status_1.default.FORBIDDEN, 'Only the seller on this offer can submit its contract details');
        }
        if (((_b = found.property) === null || _b === void 0 ? void 0 : _b.toString()) !== propertyId) {
            throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'This offer is not for this property');
        }
        if (found.status !== offer_constants_1.OFFER_STATUS.accepted) {
            throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'Contract details can only be submitted for an accepted offer');
        }
        if (found.isContractDetailsSubmitted ||
            (yield propertyContract_models_1.PropertyContract.exists({ offer: found._id }))) {
            throw new AppError_1.default(http_status_1.default.CONFLICT, propertyContract_constants_1.CONTRACT_ALREADY_SUBMITTED_MESSAGE);
        }
        offer = { _id: found._id, buyer: found.buyer };
    }
    // findById goes through the pre('findOne') hook, so deleted listings 404.
    const property = yield properties_models_1.Property.findById(propertyId);
    if (!property) {
        throw new AppError_1.default(http_status_1.default.NOT_FOUND, 'Property not found');
    }
    if (((_c = property.seller) === null || _c === void 0 ? void 0 : _c.toString()) !== sellerId) {
        throw new AppError_1.default(http_status_1.default.FORBIDDEN, 'You can only mark your own property as Under Contract');
    }
    // NEW FLOW: from an accepted offer, a property that is already Under Contract
    // (e.g. the seller marked it manually first) is allowed and keeps its status.
    const keepsUnderContract = Boolean(offer) && property.status === properties_constants_1.STATUS.under_contact;
    if (!propertyContract_constants_1.CONTRACT_ALLOWED_FROM_STATUSES.includes(property.status) && !keepsUnderContract) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, (_d = BLOCKED_STATUS_MESSAGES[property.status]) !== null && _d !== void 0 ? _d : `A property with status "${property.status}" cannot be marked as Under Contract`);
    }
    const previousStatus = property.status;
    let committed;
    const session = yield mongoose_1.default.startSession();
    try {
        // withTransaction retries transient errors (e.g. write conflicts) and
        // aborts on any thrown error, so either all writes commit or none do.
        yield session.withTransaction(() => __awaiter(void 0, void 0, void 0, function* () {
            var _a, _b;
            const unchangedFilter = {
                _id: property._id,
                seller: property.seller,
                status: previousStatus,
                isDeleted: false,
            };
            // Only flip the status if nobody changed it since we read it above.
            // NEW FLOW: when it is already Under Contract, just re-check it in the
            // transaction and leave it as it is.
            const updatedProperty = keepsUnderContract
                ? yield properties_models_1.Property.findOne(unchangedFilter).session(session)
                : yield properties_models_1.Property.findOneAndUpdate(unchangedFilter, { status: properties_constants_1.STATUS.under_contact }, { new: true, session });
            if (!updatedProperty) {
                throw new AppError_1.default(http_status_1.default.CONFLICT, "This property's status changed while you were submitting. Please refresh and try again.");
            }
            // NEW FLOW: mark the offer. The condition makes a second submission for
            // the same offer (e.g. a double click) fail with 409.
            if (offer) {
                const updatedOffer = yield offer_models_1.Offer.findOneAndUpdate({
                    _id: offer._id,
                    status: offer_constants_1.OFFER_STATUS.accepted,
                    isContractDetailsSubmitted: { $ne: true },
                    isDeleted: { $ne: true },
                }, { isContractDetailsSubmitted: true }, { new: true, session });
                if (!updatedOffer) {
                    throw new AppError_1.default(http_status_1.default.CONFLICT, propertyContract_constants_1.CONTRACT_ALREADY_SUBMITTED_MESSAGE);
                }
            }
            const [created] = yield propertyContract_models_1.PropertyContract.create([
                {
                    property: property._id,
                    seller: property.seller,
                    buyerName,
                    closingDate,
                    titleCompany,
                    previousStatus,
                    // NEW FLOW: contract details from accepted offers
                    offer: (_a = offer === null || offer === void 0 ? void 0 : offer._id) !== null && _a !== void 0 ? _a : null,
                    buyer: (_b = offer === null || offer === void 0 ? void 0 : offer.buyer) !== null && _b !== void 0 ? _b : null,
                    buyerContactSource,
                    certifiedAt: new Date(),
                    source: offer ? propertyContract_constants_1.CONTRACT_SOURCE.offer_accepted : propertyContract_constants_1.CONTRACT_SOURCE.manual,
                },
            ], { session });
            committed = {
                contract: created.toObject(),
                property: updatedProperty.toObject(),
            };
        }));
    }
    catch (error) {
        // The unique { offer } index is the last line of defense against two
        // contracts for one offer.
        if ((error === null || error === void 0 ? void 0 : error.code) === 11000) {
            throw new AppError_1.default(http_status_1.default.CONFLICT, propertyContract_constants_1.CONTRACT_ALREADY_SUBMITTED_MESSAGE);
        }
        throw error;
    }
    finally {
        yield session.endSession();
    }
    if (!committed) {
        throw new AppError_1.default(http_status_1.default.INTERNAL_SERVER_ERROR, 'Failed to mark property as Under Contract');
    }
    // Fire-and-forget: the response must not wait for email / notification,
    // and their failures are logged inside without failing the request.
    void (0, propertyContract_utils_1.notifyAdminsOfPropertyContract)(Object.assign(Object.assign({}, committed), { sellerId }));
    return committed.contract;
});
// ============================== admin reads ==============================
// Outputs null instead of dropping the key when a field is missing, so every
// item has the same documented shape.
const orNull = (field) => ({ $ifNull: [field, null] });
// Joins the live property and the seller, drops contracts whose property was
// soft-deleted, and shapes each item for the admin dashboard.
const contractDetailStages = () => [
    {
        $lookup: {
            from: properties_models_1.Property.collection.name,
            localField: 'property',
            foreignField: '_id',
            as: 'property',
        },
    },
    { $unwind: '$property' },
    { $match: { 'property.isDeleted': { $ne: true } } },
    {
        $lookup: {
            from: user_models_1.User.collection.name,
            localField: 'seller',
            foreignField: '_id',
            as: 'seller',
        },
    },
    { $unwind: { path: '$seller', preserveNullAndEmptyArrays: true } },
    // NEW FLOW: the linked buyer (offer flow only) and their activity on this listing.
    {
        $lookup: {
            from: user_models_1.User.collection.name,
            localField: 'buyer',
            foreignField: '_id',
            as: 'buyerUser',
        },
    },
    { $unwind: { path: '$buyerUser', preserveNullAndEmptyArrays: true } },
    {
        $lookup: {
            from: buyerActivity_models_1.BuyerActivity.collection.name,
            let: { buyerId: '$buyer', propertyId: '$property._id' },
            pipeline: [
                {
                    $match: {
                        $expr: {
                            $and: [
                                { $eq: ['$buyer', '$$buyerId'] },
                                { $eq: ['$property', '$$propertyId'] },
                            ],
                        },
                    },
                },
                { $limit: 1 },
            ],
            as: 'buyerActivity',
        },
    },
    { $unwind: { path: '$buyerActivity', preserveNullAndEmptyArrays: true } },
    {
        $project: {
            _id: 1,
            buyerName: orNull('$buyerName'),
            closingDate: orNull('$closingDate'),
            titleCompany: orNull('$titleCompany'),
            previousStatus: 1,
            createdAt: 1,
            updatedAt: 1,
            // NEW FLOW: contract details from accepted offers. Older records have
            // none of these; they were all manual submissions.
            offer: orNull('$offer'),
            source: { $ifNull: ['$source', propertyContract_constants_1.CONTRACT_SOURCE.manual] },
            buyerContactSource: orNull('$buyerContactSource'),
            certifiedAt: orNull('$certifiedAt'),
            buyer: {
                $cond: [
                    { $ifNull: ['$buyerUser._id', false] },
                    {
                        _id: '$buyerUser._id',
                        name: orNull('$buyerUser.name'),
                        email: orNull('$buyerUser.email'),
                        phoneNumber: orNull('$buyerUser.phoneNumber'),
                    },
                    null,
                ],
            },
            buyerActivity: {
                $cond: [
                    { $ifNull: ['$buyerActivity._id', false] },
                    Object.assign(Object.assign({ _id: '$buyerActivity._id' }, Object.fromEntries(buyerActivity_constants_1.BUYER_ACTIVITY_FIELDS.map(field => [
                        field,
                        orNull(`$buyerActivity.${field}`),
                    ]))), { createdAt: '$buyerActivity.createdAt', updatedAt: '$buyerActivity.updatedAt' }),
                    null,
                ],
            },
            property: {
                _id: '$property._id',
                streetAddress: orNull('$property.streetAddress'),
                city: orNull('$property.city'),
                state: orNull('$property.state'),
                zipCode: orNull('$property.zipCode'),
                county: orNull('$property.county'),
                propertyType: orNull('$property.propertyType'),
                listingPrice: orNull('$property.listingPrice'),
                photos: { $ifNull: ['$property.photos', []] },
                status: orNull('$property.status'),
            },
            // null if the seller's user document no longer exists.
            seller: {
                $cond: [
                    { $ifNull: ['$seller._id', false] },
                    {
                        _id: '$seller._id',
                        name: orNull('$seller.name'),
                        email: orNull('$seller.email'),
                        phoneNumber: orNull('$seller.phoneNumber'),
                        profile: orNull('$seller.profile'),
                    },
                    null,
                ],
            },
        },
    },
    // NEW FLOW: hasPlatformActivity = the buyer activity has at least one
    // timestamp; needsReview = that, plus an "independent" or "unsure" answer.
    {
        $addFields: {
            hasPlatformActivity: {
                $or: buyerActivity_constants_1.BUYER_ACTIVITY_FIELDS.map(field => ({
                    $ne: [{ $ifNull: [`$buyerActivity.${field}`, null] }, null],
                })),
            },
        },
    },
    {
        $addFields: {
            needsReview: {
                $and: [
                    '$hasPlatformActivity',
                    {
                        $in: [
                            { $ifNull: ['$buyerContactSource', null] },
                            propertyContract_constants_1.NEEDS_REVIEW_CONTACT_SOURCES,
                        ],
                    },
                ],
            },
        },
    },
];
const SEARCHABLE_FIELDS = [
    'property.streetAddress',
    'property.city',
    'property.zipCode',
    'seller.name',
    'seller.email',
    'buyerName',
    'titleCompany',
    // NEW FLOW: the linked buyer (offer flow)
    'buyer.name',
    'buyer.email',
];
const toPositiveInt = (value, fallback) => {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};
const queryString = (value) => typeof value === 'string' ? value.trim() : '';
const getAllPropertyContracts = (query) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c, _d;
    const page = toPositiveInt(query.page, 1);
    const limit = Math.min(toPositiveInt(query.limit, propertyContract_constants_1.PROPERTY_CONTRACT_DEFAULT_LIMIT), propertyContract_constants_1.PROPERTY_CONTRACT_MAX_LIMIT);
    const searchTerm = queryString(query.searchTerm);
    const status = queryString(query.status);
    const sortBy = queryString(query.sortBy) || 'createdAt';
    const sortOrder = (queryString(query.sortOrder) || 'desc').toLowerCase();
    if (status && !properties_constants_1.STATUS_OPTIONS.includes(status)) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, `status must be one of: ${properties_constants_1.STATUS_OPTIONS.join(', ')}`);
    }
    const sortField = propertyContract_constants_1.PROPERTY_CONTRACT_SORT_FIELDS[sortBy];
    if (!sortField) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, `sortBy must be one of: ${Object.keys(propertyContract_constants_1.PROPERTY_CONTRACT_SORT_FIELDS).join(', ')}`);
    }
    if (sortOrder !== 'asc' && sortOrder !== 'desc') {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'sortOrder must be asc or desc');
    }
    const direction = sortOrder === 'asc' ? 1 : -1;
    // NEW FLOW: source, buyerContactSource and needsReview filters.
    const source = queryString(query.source);
    if (source && !propertyContract_constants_1.CONTRACT_SOURCES.includes(source)) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, `source must be one of: ${propertyContract_constants_1.CONTRACT_SOURCES.join(', ')}`);
    }
    const buyerContactSource = queryString(query.buyerContactSource);
    if (buyerContactSource && !propertyContract_constants_1.BUYER_CONTACT_SOURCES.includes(buyerContactSource)) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, `buyerContactSource must be one of: ${propertyContract_constants_1.BUYER_CONTACT_SOURCES.join(', ')}`);
    }
    const needsReview = queryString(query.needsReview).toLowerCase();
    if (needsReview && needsReview !== 'true' && needsReview !== 'false') {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'needsReview must be true or false');
    }
    const match = {};
    if (status) {
        // property.status is the live status from the $lookup, not a snapshot.
        match['property.status'] = status;
    }
    if (source)
        match.source = source;
    if (buyerContactSource)
        match.buyerContactSource = buyerContactSource;
    if (needsReview)
        match.needsReview = needsReview === 'true';
    if (searchTerm) {
        const regex = new RegExp((0, propertyContract_utils_1.escapeRegex)(searchTerm), 'i');
        match.$or = SEARCHABLE_FIELDS.map(field => ({ [field]: regex }));
    }
    const pipeline = [
        ...contractDetailStages(),
        ...(Object.keys(match).length ? [{ $match: match }] : []),
        // _id as a tie-breaker keeps pagination stable.
        { $sort: { [sortField]: direction, _id: direction } },
        {
            $facet: {
                data: [{ $skip: (page - 1) * limit }, { $limit: limit }],
                total: [{ $count: 'count' }],
            },
        },
    ];
    const [result] = yield propertyContract_models_1.PropertyContract.aggregate(pipeline);
    const total = (_c = (_b = (_a = result === null || result === void 0 ? void 0 : result.total) === null || _a === void 0 ? void 0 : _a[0]) === null || _b === void 0 ? void 0 : _b.count) !== null && _c !== void 0 ? _c : 0;
    return {
        data: (_d = result === null || result === void 0 ? void 0 : result.data) !== null && _d !== void 0 ? _d : [],
        meta: {
            page,
            limit,
            total,
            totalPage: Math.ceil(total / limit),
        },
    };
});
const getPropertyContractById = (id) => __awaiter(void 0, void 0, void 0, function* () {
    if (!(0, propertyContract_utils_1.isObjectIdString)(id)) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'Invalid property contract id');
    }
    const [contract] = yield propertyContract_models_1.PropertyContract.aggregate([
        { $match: { _id: new mongoose_1.Types.ObjectId(id) } },
        ...contractDetailStages(),
    ]);
    if (!contract) {
        throw new AppError_1.default(http_status_1.default.NOT_FOUND, 'Property contract not found');
    }
    return contract;
});
exports.propertyContractService = {
    createPropertyContract,
    getAllPropertyContracts,
    getPropertyContractById,
};
