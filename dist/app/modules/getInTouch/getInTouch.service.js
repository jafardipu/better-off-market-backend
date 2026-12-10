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
exports.getInTouchService = void 0;
const http_status_1 = __importDefault(require("http-status"));
const getInTouch_models_1 = __importDefault(require("./getInTouch.models"));
const AppError_1 = __importDefault(require("../../error/AppError"));
const QueryBuilder_1 = __importDefault(require("../../class/builder/QueryBuilder"));
const getInTouch_utils_1 = require("./getInTouch.utils");
// Trimmed, de-duplicated, empty entries dropped.
const cleanList = (values) => Array.isArray(values)
    ? [...new Set(values.map((value) => String(value !== null && value !== void 0 ? value : '').trim()).filter(Boolean))]
    : [];
// Same rules as the Zod schemas (which only validate, never transform).
const cleanPreferences = (payload) => {
    var _a;
    const firstName = String((_a = payload.firstName) !== null && _a !== void 0 ? _a : '').trim();
    const counties = cleanList(payload.counties);
    const propertyTypes = cleanList(payload.propertyTypes);
    if (firstName.length > 50) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'First name must be 50 characters or fewer');
    }
    if (!counties.length) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'Please select at least one county');
    }
    if (!propertyTypes.length) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'Please select at least one property type');
    }
    return Object.assign(Object.assign({}, (firstName ? { firstName } : {})), { counties, propertyTypes });
};
// Public "notify me about new listings" form. Subscribing again with the same
// email (any letter case) updates that subscription's name, counties and
// property types and reactivates it if it was unsubscribed, instead of failing.
// The manage token is created once and kept on later updates. A confirmation
// email goes out after every save; if it fails, the save still succeeds.
const createGetInTouch = (payload) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const email = String((_a = payload.email) !== null && _a !== void 0 ? _a : '').trim().toLowerCase();
    const preferences = cleanPreferences(payload);
    const upsert = () => getInTouch_models_1.default.findOneAndUpdate({ email }, {
        $set: Object.assign(Object.assign({ email }, preferences), { isDeleted: false }),
        $setOnInsert: { manageToken: (0, getInTouch_utils_1.newManageToken)() },
    }, {
        upsert: true,
        new: true,
        runValidators: true,
        setDefaultsOnInsert: true,
        // Case-insensitive match, so older mixed-case rows are updated too.
        collation: { locale: 'en', strength: 2 },
    });
    let saved;
    try {
        saved = yield upsert();
    }
    catch (error) {
        // Two submissions of a new email at the same moment: the loser of the
        // insert race hits the unique index; the row exists now, so update it.
        if ((error === null || error === void 0 ? void 0 : error.code) !== 11000)
            throw error;
        saved = yield upsert();
    }
    if (!saved) {
        throw new AppError_1.default(http_status_1.default.INTERNAL_SERVER_ERROR, 'Failed to save your subscription');
    }
    // Rows from before tokens existed get one now.
    const manageToken = yield (0, getInTouch_utils_1.ensureManageToken)(saved._id, saved.manageToken);
    (0, getInTouch_utils_1.sendConfirmationEmail)(Object.assign(Object.assign({}, (0, getInTouch_utils_1.toSubscriptionView)(saved)), { manageToken }));
    return (0, getInTouch_utils_1.toSubscriptionView)(saved);
});
// ---- Public manage link: the token is the credential ----
const INVALID_LINK = 'This subscription link is no longer valid.';
// Active subscriptions only (the find hooks hide unsubscribed rows).
const findByManageToken = (token) => __awaiter(void 0, void 0, void 0, function* () {
    if (!(0, getInTouch_utils_1.isManageTokenShaped)(token)) {
        throw new AppError_1.default(http_status_1.default.NOT_FOUND, INVALID_LINK);
    }
    const subscription = yield getInTouch_models_1.default.findOne({ manageToken: token });
    if (!subscription) {
        throw new AppError_1.default(http_status_1.default.NOT_FOUND, INVALID_LINK);
    }
    return subscription;
});
const getManagedSubscription = (token) => __awaiter(void 0, void 0, void 0, function* () { return (0, getInTouch_utils_1.toSubscriptionView)(yield findByManageToken(token)); });
const updateManagedSubscription = (token, payload) => __awaiter(void 0, void 0, void 0, function* () {
    const preferences = cleanPreferences(payload);
    if (!(0, getInTouch_utils_1.isManageTokenShaped)(token)) {
        throw new AppError_1.default(http_status_1.default.NOT_FOUND, INVALID_LINK);
    }
    // Conditional on still being active: an unsubscribe in another tab wins.
    const updated = yield getInTouch_models_1.default.findOneAndUpdate({ manageToken: token, isDeleted: false }, { $set: preferences }, { new: true, runValidators: true });
    if (!updated) {
        throw new AppError_1.default(http_status_1.default.NOT_FOUND, INVALID_LINK);
    }
    return (0, getInTouch_utils_1.toSubscriptionView)(updated);
});
// Unsubscribe: marked inactive (never alerted, manage link then returns 404).
// Subscribing again with the same email reactivates it with the same token.
const unsubscribeManagedSubscription = (token) => __awaiter(void 0, void 0, void 0, function* () {
    if (!(0, getInTouch_utils_1.isManageTokenShaped)(token)) {
        throw new AppError_1.default(http_status_1.default.NOT_FOUND, INVALID_LINK);
    }
    const updated = yield getInTouch_models_1.default.findOneAndUpdate({ manageToken: token, isDeleted: false }, { $set: { isDeleted: true } }, { new: true });
    if (!updated) {
        throw new AppError_1.default(http_status_1.default.NOT_FOUND, INVALID_LINK);
    }
    return (0, getInTouch_utils_1.toSubscriptionView)(updated);
});
const getAllGetInTouch = (query) => __awaiter(void 0, void 0, void 0, function* () {
    query["isDeleted"] = false;
    const getInTouchModel = new QueryBuilder_1.default(getInTouch_models_1.default.find(), query)
        .search([])
        .filter()
        .paginate()
        .sort()
        .fields();
    const data = yield getInTouchModel.modelQuery;
    const meta = yield getInTouchModel.countTotal();
    return {
        data,
        meta,
    };
});
const getGetInTouchById = (id) => __awaiter(void 0, void 0, void 0, function* () {
    const result = yield getInTouch_models_1.default.findById(id);
    if (!result || (result === null || result === void 0 ? void 0 : result.isDeleted)) {
        throw new Error('GetInTouch not found!');
    }
    return result;
});
const updateGetInTouch = (id, payload) => __awaiter(void 0, void 0, void 0, function* () {
    const result = yield getInTouch_models_1.default.findByIdAndUpdate(id, payload, { new: true });
    if (!result) {
        throw new Error('Failed to update GetInTouch');
    }
    return result;
});
const deleteGetInTouch = (id) => __awaiter(void 0, void 0, void 0, function* () {
    const result = yield getInTouch_models_1.default.findByIdAndUpdate(id, { isDeleted: true }, { new: true });
    if (!result) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'Failed to delete getInTouch');
    }
    return result;
});
exports.getInTouchService = {
    createGetInTouch,
    getManagedSubscription,
    updateManagedSubscription,
    unsubscribeManagedSubscription,
    getAllGetInTouch,
    getGetInTouchById,
    updateGetInTouch,
    deleteGetInTouch,
};
