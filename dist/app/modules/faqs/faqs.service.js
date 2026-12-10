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
var __rest = (this && this.__rest) || function (s, e) {
    var t = {};
    for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p) && e.indexOf(p) < 0)
        t[p] = s[p];
    if (s != null && typeof Object.getOwnPropertySymbols === "function")
        for (var i = 0, p = Object.getOwnPropertySymbols(s); i < p.length; i++) {
            if (e.indexOf(p[i]) < 0 && Object.prototype.propertyIsEnumerable.call(s, p[i]))
                t[p[i]] = s[p[i]];
        }
    return t;
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.faqsService = void 0;
const http_status_1 = __importDefault(require("http-status"));
const faqs_models_1 = __importDefault(require("./faqs.models"));
const AppError_1 = __importDefault(require("../../error/AppError"));
const QueryBuilder_1 = __importDefault(require("../../class/builder/QueryBuilder"));
const mongoose_1 = __importDefault(require("mongoose"));
const createFaqs = (payload) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const lastFaq = yield faqs_models_1.default.findOne({}).sort({ order: -1 }).select('order');
    const nextOrder = ((_a = lastFaq === null || lastFaq === void 0 ? void 0 : lastFaq.order) !== null && _a !== void 0 ? _a : 0) + 1;
    const result = yield faqs_models_1.default.create(Object.assign(Object.assign({}, payload), { order: nextOrder }));
    if (!result) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'Failed to create faqs');
    }
    return result;
});
const getAllFaqs = (query) => __awaiter(void 0, void 0, void 0, function* () {
    query['isDeleted'] = false;
    const { sort: _ignoredSort } = query, restQuery = __rest(query, ["sort"]);
    // Always rank by admin order; ignore client sort.
    const faqsModel = new QueryBuilder_1.default(faqs_models_1.default.find().sort({ order: 1, createdAt: 1 }), restQuery)
        .search([])
        .filter()
        .paginate()
        .fields();
    const data = yield faqsModel.modelQuery;
    const meta = yield faqsModel.countTotal();
    return {
        data,
        meta,
    };
});
const getFaqsById = (id) => __awaiter(void 0, void 0, void 0, function* () {
    const result = yield faqs_models_1.default.findById(id);
    if (!result || (result === null || result === void 0 ? void 0 : result.isDeleted)) {
        throw new Error('Faqs not found!');
    }
    return result;
});
const updateFaqs = (id, payload) => __awaiter(void 0, void 0, void 0, function* () {
    const result = yield faqs_models_1.default.findByIdAndUpdate(id, payload, { new: true });
    if (!result) {
        throw new Error('Failed to update Faqs');
    }
    return result;
});
const reorderFaqs = (orders) => __awaiter(void 0, void 0, void 0, function* () {
    if (!Array.isArray(orders) || orders.length === 0) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'orders is required');
    }
    const bulkOps = orders.map(({ id, order }) => {
        if (!mongoose_1.default.Types.ObjectId.isValid(id)) {
            throw new AppError_1.default(http_status_1.default.BAD_REQUEST, `Invalid FAQ id: ${id}`);
        }
        if (typeof order !== 'number' || !Number.isFinite(order)) {
            throw new AppError_1.default(http_status_1.default.BAD_REQUEST, `Invalid order for FAQ id: ${id}`);
        }
        return {
            updateOne: {
                filter: { _id: id, isDeleted: false },
                update: { $set: { order } },
            },
        };
    });
    const session = yield mongoose_1.default.startSession();
    try {
        session.startTransaction();
        yield faqs_models_1.default.bulkWrite(bulkOps, { session });
        yield session.commitTransaction();
    }
    catch (error) {
        yield session.abortTransaction();
        throw error;
    }
    finally {
        session.endSession();
    }
    return { updated: orders.length };
});
const deleteFaqs = (id) => __awaiter(void 0, void 0, void 0, function* () {
    const result = yield faqs_models_1.default.findByIdAndUpdate(id, { isDeleted: true }, { new: true });
    if (!result) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'Failed to delete faqs');
    }
    return result;
});
exports.faqsService = {
    createFaqs,
    getAllFaqs,
    getFaqsById,
    updateFaqs,
    reorderFaqs,
    deleteFaqs,
};
