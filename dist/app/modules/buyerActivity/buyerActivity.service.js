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
exports.buyerActivityService = void 0;
const http_status_1 = __importDefault(require("http-status"));
const mongoose_1 = require("mongoose");
const AppError_1 = __importDefault(require("../../error/AppError"));
const properties_models_1 = require("../properties/properties.models");
const user_models_1 = require("../user/user.models");
const propertyContract_models_1 = require("../propertyContract/propertyContract.models");
const buyerActivity_models_1 = require("./buyerActivity.models");
const buyerActivity_constants_1 = require("./buyerActivity.constants");
const isObjectIdString = (value) => typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const toPositiveInt = (value, fallback) => {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};
const queryString = (value) => typeof value === 'string' ? value.trim() : '';
// Outputs null instead of dropping the key when a field is missing, so every
// item has the same documented shape.
const orNull = (field) => ({ $ifNull: [field, null] });
// `null` when the joined document is missing, otherwise the given shape.
const objectOrNull = (idPath, shape) => ({
    $cond: [{ $ifNull: [idPath, false] }, shape, null],
});
const getAllBuyerActivities = (query) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c, _d;
    const page = toPositiveInt(query.page, 1);
    const limit = Math.min(toPositiveInt(query.limit, buyerActivity_constants_1.BUYER_ACTIVITY_DEFAULT_LIMIT), buyerActivity_constants_1.BUYER_ACTIVITY_MAX_LIMIT);
    const searchTerm = queryString(query.searchTerm);
    const sortBy = queryString(query.sortBy) || 'updatedAt';
    const sortOrder = (queryString(query.sortOrder) || 'desc').toLowerCase();
    const sortField = buyerActivity_constants_1.BUYER_ACTIVITY_SORT_FIELDS[sortBy];
    if (!sortField) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, `sortBy must be one of: ${Object.keys(buyerActivity_constants_1.BUYER_ACTIVITY_SORT_FIELDS).join(', ')}`);
    }
    if (sortOrder !== 'asc' && sortOrder !== 'desc') {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'sortOrder must be asc or desc');
    }
    const direction = sortOrder === 'asc' ? 1 : -1;
    // ?buyer= / ?property= / ?seller= narrow the list before any joins (indexed).
    const idMatch = {};
    for (const key of ['buyer', 'property', 'seller']) {
        const value = queryString(query[key]);
        if (!value)
            continue;
        if (!isObjectIdString(value)) {
            throw new AppError_1.default(http_status_1.default.BAD_REQUEST, `${key} must be a valid id`);
        }
        idMatch[key] = new mongoose_1.Types.ObjectId(value);
    }
    const pipeline = [
        ...(Object.keys(idMatch).length ? [{ $match: idMatch }] : []),
        {
            $lookup: {
                from: properties_models_1.Property.collection.name,
                localField: 'property',
                foreignField: '_id',
                as: 'propertyDoc',
            },
        },
        { $unwind: '$propertyDoc' },
        // Same rule as property contracts: soft-deleted listings are hidden.
        { $match: { 'propertyDoc.isDeleted': { $ne: true } } },
        {
            $lookup: {
                from: user_models_1.User.collection.name,
                localField: 'buyer',
                foreignField: '_id',
                as: 'buyerDoc',
            },
        },
        { $unwind: { path: '$buyerDoc', preserveNullAndEmptyArrays: true } },
        {
            $lookup: {
                from: user_models_1.User.collection.name,
                localField: 'seller',
                foreignField: '_id',
                as: 'sellerDoc',
            },
        },
        { $unwind: { path: '$sellerDoc', preserveNullAndEmptyArrays: true } },
        {
            // The latest contract for this buyer + property, if any.
            $lookup: {
                from: propertyContract_models_1.PropertyContract.collection.name,
                let: { buyerId: '$buyer', propertyId: '$property' },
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
                    { $sort: { createdAt: -1 } },
                    { $limit: 1 },
                ],
                as: 'contractDoc',
            },
        },
        { $unwind: { path: '$contractDoc', preserveNullAndEmptyArrays: true } },
        {
            $project: Object.assign(Object.assign({ _id: 1, createdAt: 1, updatedAt: 1 }, Object.fromEntries(buyerActivity_constants_1.BUYER_ACTIVITY_FIELDS.map(field => [field, orNull(`$${field}`)]))), { 
                // The stored id, so the dashboard can show it when `buyer` is null
                // (no users document for it).
                buyerId: '$buyer', buyer: objectOrNull('$buyerDoc._id', {
                    _id: '$buyerDoc._id',
                    name: orNull('$buyerDoc.name'),
                    email: orNull('$buyerDoc.email'),
                    phoneNumber: orNull('$buyerDoc.phoneNumber'),
                    profile: orNull('$buyerDoc.profile'),
                }), property: {
                    _id: '$propertyDoc._id',
                    streetAddress: orNull('$propertyDoc.streetAddress'),
                    city: orNull('$propertyDoc.city'),
                    state: orNull('$propertyDoc.state'),
                    zipCode: orNull('$propertyDoc.zipCode'),
                    status: orNull('$propertyDoc.status'),
                    photos: { $ifNull: ['$propertyDoc.photos', []] },
                }, seller: objectOrNull('$sellerDoc._id', {
                    _id: '$sellerDoc._id',
                    name: orNull('$sellerDoc.name'),
                    email: orNull('$sellerDoc.email'),
                }), contract: objectOrNull('$contractDoc._id', {
                    _id: '$contractDoc._id',
                    buyerContactSource: orNull('$contractDoc.buyerContactSource'),
                    certifiedAt: orNull('$contractDoc.certifiedAt'),
                    createdAt: '$contractDoc.createdAt',
                }) }),
        },
    ];
    if (searchTerm) {
        const regex = new RegExp(escapeRegex(searchTerm), 'i');
        pipeline.push({
            $match: {
                $or: buyerActivity_constants_1.BUYER_ACTIVITY_SEARCHABLE_FIELDS.map(field => ({ [field]: regex })),
            },
        });
    }
    pipeline.push(
    // _id as a tie-breaker keeps pagination stable.
    { $sort: { [sortField]: direction, _id: direction } }, {
        $facet: {
            data: [{ $skip: (page - 1) * limit }, { $limit: limit }],
            total: [{ $count: 'count' }],
        },
    });
    const [result] = yield buyerActivity_models_1.BuyerActivity.aggregate(pipeline);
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
exports.buyerActivityService = {
    getAllBuyerActivities,
};
