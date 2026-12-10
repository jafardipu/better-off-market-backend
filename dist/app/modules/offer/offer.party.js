"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.logTurnRefusal = exports.resolveOfferParty = exports.sameId = exports.idOf = void 0;
const http_status_1 = __importDefault(require("http-status"));
const AppError_1 = __importDefault(require("../../error/AppError"));
// Works for ObjectIds, id strings and populated documents (a populated
// document's toString() is "[object Object]", so read its _id first). A
// populated ref whose user was deleted is null and matches nothing.
const idOf = (value) => {
    if (value === null || value === undefined)
        return '';
    const withId = value;
    const raw = typeof value === 'object' && withId._id !== undefined ? withId._id : value;
    return raw === null || raw === undefined ? '' : String(raw);
};
exports.idOf = idOf;
const sameId = (a, b) => {
    const left = (0, exports.idOf)(a);
    return left !== '' && left === (0, exports.idOf)(b);
};
exports.sameId = sameId;
const resolveOfferParty = (offer, userId) => {
    if ((0, exports.sameId)(userId, offer.seller))
        return 'seller';
    if ((0, exports.sameId)(userId, offer.buyer))
        return 'buyer';
    throw new AppError_1.default(http_status_1.default.FORBIDDEN, 'You are not a party to this offer');
};
exports.resolveOfferParty = resolveOfferParty;
// Logged when a turn check refuses an action, so a mismatch between what the
// caller's screen showed and what the server saw can be diagnosed.
const logTurnRefusal = (action, offer, userId, party) => {
    console.warn(`[offer ${action}] refused by turn check: ${JSON.stringify({
        offerId: (0, exports.idOf)(offer._id),
        userId: (0, exports.idOf)(userId),
        buyer: (0, exports.idOf)(offer.buyer),
        seller: (0, exports.idOf)(offer.seller),
        lastActionBy: offer.lastActionBy,
        status: offer.status,
        computedParty: party,
    })}`);
};
exports.logTurnRefusal = logTurnRefusal;
