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
exports.offerService = void 0;
const http_status_1 = __importDefault(require("http-status"));
const AppError_1 = __importDefault(require("../../error/AppError"));
const QueryBuilder_1 = __importDefault(require("../../class/builder/QueryBuilder"));
const offer_constants_1 = require("./offer.constants");
const offer_party_1 = require("./offer.party");
const offer_models_1 = require("./offer.models");
const properties_models_1 = require("../properties/properties.models");
const properties_constants_1 = require("../properties/properties.constants");
// OLD FLOW (contracts / e-signing) — disabled for now on attorney advice.
// import { generateOfferPdf, generatePropertyPdf } from './offer.utils';
// OLD FLOW (contracts / e-signing) — disabled for now on attorney advice.
// import { Agreement } from '../agreement/agreement.model';
// NEW FLOW: offer-accept notifications
const offer_utils_1 = require("./offer.utils");
// NEW FLOW: buyer activity tracking
const buyerActivity_utils_1 = require("../buyerActivity/buyerActivity.utils");
const mongoose_1 = __importDefault(require("mongoose"));
const notification_utils_1 = require("../notification/notification.utils");
const properties_utils_1 = require("../properties/properties.utils");
const user_models_1 = require("../user/user.models");
const activityEmail_1 = require("../../utils/activityEmail");
const config_1 = __importDefault(require("../../config"));
// Buyer submits the first offer on a property
// Property.totalOffers counts the listing's offers that are not withdrawn
// (rejected/accepted still count). createOffer increments it; withdrawOffer and
// deleteOffer (of a not-yet-withdrawn offer) decrement it. To fix drifted data:
// npm run recount:property-offers. The $gt guard keeps it from going negative.
const decrementPropertyOfferCount = (propertyId) => properties_models_1.Property.updateOne({ _id: propertyId, totalOffers: { $gt: 0 } }, { $inc: { totalOffers: -1 } });
const createOffer = (buyerId, propertyId, terms, supportingDocuments) => __awaiter(void 0, void 0, void 0, function* () {
    const property = yield properties_models_1.Property.findById(propertyId).populate('seller');
    if (!property) {
        throw new AppError_1.default(http_status_1.default.NOT_FOUND, 'Property not found');
    }
    if (property.status === properties_constants_1.STATUS.rejected || property.status === properties_constants_1.STATUS.sold || property.status === properties_constants_1.STATUS.pending) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'Property is not available for offer');
    }
    const seller = property.seller;
    if (!(seller === null || seller === void 0 ? void 0 : seller._id)) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'This listing has no seller, so an offer cannot be submitted');
    }
    if (seller._id.toString() === buyerId) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'You cannot make an offer on your own property');
    }
    const existing = yield offer_models_1.Offer.findOne({
        property: propertyId,
        buyer: buyerId,
        status: { $nin: offer_constants_1.CLOSED_OFFER_STATUSES },
    });
    if (existing) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'You already have an active offer on this property');
    }
    const result = yield offer_models_1.Offer.create({
        property: propertyId,
        buyer: buyerId,
        seller: seller._id,
        status: offer_constants_1.OFFER_STATUS.pending,
        currentRound: 1,
        lastActionBy: 'buyer',
        currentTerms: terms,
        supportingDocuments: supportingDocuments || [],
        history: [
            Object.assign(Object.assign({}, terms), { status: offer_constants_1.OFFER_STATUS.pending, round: 1, madeBy: 'buyer', madeByUser: buyerId }),
        ],
    });
    yield properties_models_1.Property.findByIdAndUpdate(propertyId, { $inc: { totalOffers: 1 } });
    // NEW FLOW: buyer activity tracking (first offer on this listing)
    void (0, buyerActivity_utils_1.recordBuyerActivity)(buyerId, propertyId, 'firstOfferSubmittedAt', {
        sellerId: seller._id,
    });
    const buyer = yield user_models_1.User.findById(buyerId).select('-password');
    const notificationPayload = {
        message: `A Offer received from ${buyer === null || buyer === void 0 ? void 0 : buyer.name} for your property `,
        description: `Please review the offer for your property ${(0, properties_utils_1.propertyAddress)(property.streetAddress, property.city, property.state, property.zipCode)} and respond accordingly.`,
        userId: seller._id.toString(),
        fcmToken: seller === null || seller === void 0 ? void 0 : seller.fcmToken,
        link: `/user/offers-received/${result._id}`,
    };
    (0, notification_utils_1.sendNotificationMessage)(notificationPayload);
    const offerAddress = (0, properties_utils_1.propertyAddress)(property.streetAddress, property.city, property.state, property.zipCode);
    (0, activityEmail_1.sendActivityEmail)({
        to: seller === null || seller === void 0 ? void 0 : seller.email,
        userName: seller === null || seller === void 0 ? void 0 : seller.name,
        subject: 'You received an offer on your listing',
        title: 'New Offer',
        body: `${(buyer === null || buyer === void 0 ? void 0 : buyer.name) || 'A buyer'} submitted an offer on your listing. Review it and respond from your offers.`,
        detailLabel: 'Property',
        detailValue: offerAddress,
        actionUrl: `${config_1.default.client_Url}/user/offers-received/${result._id}`,
        actionLabel: 'Review Offer',
    });
    const admin = yield user_models_1.User.GetAdminUser();
    if (admin === null || admin === void 0 ? void 0 : admin._id) {
        const adminNotificationPayload = {
            message: `A Offer submitted for  property ${(0, properties_utils_1.propertyAddress)(property.streetAddress, property.city, property.state, property.zipCode)} by ${buyer === null || buyer === void 0 ? void 0 : buyer.name}`,
            description: `${buyer === null || buyer === void 0 ? void 0 : buyer.name} has  submitted an offer for ${seller === null || seller === void 0 ? void 0 : seller.name} property ${(0, properties_utils_1.propertyAddress)(property.streetAddress, property.city, property.state, property.zipCode)}.`,
            userId: admin._id.toString(),
            fcmToken: admin === null || admin === void 0 ? void 0 : admin.fcmToken,
            link: `/orders/${result._id}`,
        };
        (0, notification_utils_1.sendNotificationMessage)(adminNotificationPayload);
    }
    return result;
});
// Either party (whoever did NOT act last) submits a counter
const counterOffer = (offerId, userId, terms) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c, _d;
    const offer = yield ((_c = (_b = (_a = offer_models_1.Offer.findById(offerId)) === null || _a === void 0 ? void 0 : _a.populate('property')) === null || _b === void 0 ? void 0 : _b.populate('buyer')) === null || _c === void 0 ? void 0 : _c.populate('seller'));
    if (!offer) {
        throw new AppError_1.default(http_status_1.default.NOT_FOUND, 'Offer not found');
    }
    if (offer_constants_1.CLOSED_OFFER_STATUSES.includes(offer.status)) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'This offer is closed and can no longer be countered');
    }
    const actingAs = (0, offer_party_1.resolveOfferParty)(offer, userId);
    // enforce turn-taking: you can't counter your own still-pending offer
    if (offer.lastActionBy === actingAs) {
        (0, offer_party_1.logTurnRefusal)('counter', offer, userId, actingAs);
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'Waiting for the other party to respond before you can counter again');
    }
    const nextRound = offer.currentRound + 1;
    // Conditional on the state checked above, so two counters sent at the same
    // time (or a double-click) can't both apply.
    const result = yield offer_models_1.Offer.findOneAndUpdate({
        _id: offerId,
        status: offer.status,
        lastActionBy: offer.lastActionBy,
        currentRound: offer.currentRound,
    }, {
        status: offer_constants_1.OFFER_STATUS.countered,
        currentRound: nextRound,
        lastActionBy: actingAs,
        currentTerms: terms,
        $push: {
            history: Object.assign(Object.assign({}, terms), { status: offer_constants_1.OFFER_STATUS.countered, round: nextRound, madeBy: actingAs, madeByUser: userId }),
        },
    }, { new: true, runValidators: true });
    if (!result) {
        throw new AppError_1.default(http_status_1.default.CONFLICT, 'This offer was just updated. Reload and try again.');
    }
    const buyer = offer === null || offer === void 0 ? void 0 : offer.buyer;
    const seller = offer === null || offer === void 0 ? void 0 : offer.seller;
    const property = offer === null || offer === void 0 ? void 0 : offer.property;
    // NEW FLOW: buyer activity tracking (first counter-offer by either party, recorded for the buyer)
    if (result) {
        void (0, buyerActivity_utils_1.recordBuyerActivity)(buyer === null || buyer === void 0 ? void 0 : buyer._id, property === null || property === void 0 ? void 0 : property._id, 'firstNegotiationAt', {
            sellerId: property === null || property === void 0 ? void 0 : property.seller,
        });
    }
    const notificationPayload = {
        message: `A counter offer has been received from ${actingAs} ${actingAs === 'buyer' ? buyer === null || buyer === void 0 ? void 0 : buyer.name : seller === null || seller === void 0 ? void 0 : seller.name}.`,
        description: `${actingAs === 'buyer' ? buyer === null || buyer === void 0 ? void 0 : buyer.name : seller === null || seller === void 0 ? void 0 : seller.name} has submitted a counter offer for the property ${(0, properties_utils_1.propertyAddress)(property.streetAddress, property.city, property.state, property.zipCode)}.`,
        userId: actingAs === 'buyer' ? seller._id.toString() : buyer._id.toString(),
        fcmToken: actingAs === 'buyer' ? seller.fcmToken : buyer.fcmToken,
        link: actingAs === 'buyer' ? `/user/offers-received/${offerId}` : `/review-sent-offer?offer=${offerId}`,
    };
    (0, notification_utils_1.sendNotificationMessage)(notificationPayload);
    const counterAddress = (0, properties_utils_1.propertyAddress)(property.streetAddress, property.city, property.state, property.zipCode);
    const recipient = actingAs === 'buyer' ? seller : buyer;
    (0, activityEmail_1.sendActivityEmail)({
        to: recipient === null || recipient === void 0 ? void 0 : recipient.email,
        userName: recipient === null || recipient === void 0 ? void 0 : recipient.name,
        subject: 'You received a counter offer',
        title: 'Counter Offer',
        body: `${actingAs === 'buyer' ? buyer === null || buyer === void 0 ? void 0 : buyer.name : seller === null || seller === void 0 ? void 0 : seller.name} sent a counter offer. Review the updated terms and respond.`,
        detailLabel: 'Property',
        detailValue: counterAddress,
        actionUrl: `${config_1.default.client_Url}${actingAs === 'buyer' ? `/user/offers-received/${offerId}` : `/review-sent-offer?offer=${offerId}`}`,
        actionLabel: 'Review Counter Offer',
    });
    const admin = yield user_models_1.User.GetAdminUser();
    const adminNotificationPayload = {
        message: `A new counter offer has been submitted.`,
        description: `A counter offer has been submitted from ${actingAs} ${actingAs === 'buyer' ? buyer === null || buyer === void 0 ? void 0 : buyer.name : seller === null || seller === void 0 ? void 0 : seller.name} for the property ${(0, properties_utils_1.propertyAddress)(property.streetAddress, property.city, property.state, property.zipCode)}.`,
        userId: (_d = admin._id) === null || _d === void 0 ? void 0 : _d.toString(),
        fcmToken: admin.fcmToken,
    };
    (0, notification_utils_1.sendNotificationMessage)(adminNotificationPayload);
    return result;
});
const getAllOffers = (query) => __awaiter(void 0, void 0, void 0, function* () {
    const offerQuery = new QueryBuilder_1.default(offer_models_1.Offer.find().populate('property').populate('buyer').populate('seller'), query)
        .filter()
        .paginate()
        .sort()
        .fields();
    const data = yield offerQuery.modelQuery;
    const meta = yield offerQuery.countTotal();
    return { data, meta };
});
const getMyOffers = (buyerId, query) => __awaiter(void 0, void 0, void 0, function* () {
    const offerQuery = new QueryBuilder_1.default(offer_models_1.Offer.find({ buyer: buyerId }).populate('property').populate('seller'), query)
        .filter()
        .paginate()
        .sort()
        .fields();
    const data = yield offerQuery.modelQuery;
    const meta = yield offerQuery.countTotal();
    return { data, meta };
});
const getOfferStats = () => __awaiter(void 0, void 0, void 0, function* () {
    const statusAgg = yield offer_models_1.Offer.aggregate([
        { $match: { isDeleted: false } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
    ]);
    const countMap = new Map(statusAgg.map((s) => [s._id, s.count]));
    const totalOffers = statusAgg.reduce((sum, s) => sum + s.count, 0);
    return {
        totalOffers,
        pending: (countMap.get(offer_constants_1.OFFER_STATUS.pending) || 0) +
            (countMap.get(offer_constants_1.OFFER_STATUS.countered) || 0),
        accepted: countMap.get(offer_constants_1.OFFER_STATUS.accepted) || 0,
        rejected: countMap.get(offer_constants_1.OFFER_STATUS.rejected) || 0,
        withdrawn: countMap.get(offer_constants_1.OFFER_STATUS.withdrawn) || 0,
    };
});
// offers I (seller) have received
const getReceivedOffers = (sellerId, query) => __awaiter(void 0, void 0, void 0, function* () {
    const offerQuery = new QueryBuilder_1.default(offer_models_1.Offer.find({ seller: sellerId }).populate('property').populate('buyer'), query)
        .filter()
        .paginate()
        .sort()
        .fields();
    const data = yield offerQuery.modelQuery;
    const meta = yield offerQuery.countTotal();
    return { data, meta };
});
const getOfferById = (id) => __awaiter(void 0, void 0, void 0, function* () {
    const result = yield offer_models_1.Offer.findById(id)
        .populate('property')
        .populate('buyer')
        .populate('seller');
    if (!result) {
        throw new AppError_1.default(http_status_1.default.NOT_FOUND, 'Offer not found');
    }
    return result;
});
// Edit — only allowed while the offer is still in its very first round
// and only by the buyer who created it (fixing a typo/mistake before anyone responds)
const updateOffer = (offerId, userId, terms) => __awaiter(void 0, void 0, void 0, function* () {
    const offer = yield offer_models_1.Offer.findById(offerId);
    if (!offer) {
        throw new AppError_1.default(http_status_1.default.NOT_FOUND, 'Offer not found');
    }
    if ((0, offer_party_1.resolveOfferParty)(offer, userId) !== 'buyer') {
        throw new AppError_1.default(http_status_1.default.FORBIDDEN, 'Only the buyer who made this offer can edit it');
    }
    if (offer.status !== offer_constants_1.OFFER_STATUS.pending || offer.currentRound !== 1) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'This offer can no longer be edited — send a counter instead');
    }
    const updatedTerms = Object.assign(Object.assign({}, offer.currentTerms), terms);
    const result = yield offer_models_1.Offer.findByIdAndUpdate(offerId, {
        currentTerms: updatedTerms,
        'history.0': Object.assign(Object.assign({}, updatedTerms), { round: 1, madeBy: 'buyer', madeByUser: userId, createdAt: offer.history[0].createdAt }),
    }, { new: true, runValidators: true });
    return result;
});
const deleteOffer = (offerId, userId) => __awaiter(void 0, void 0, void 0, function* () {
    const offer = yield offer_models_1.Offer.findById(offerId);
    if (!offer) {
        throw new AppError_1.default(http_status_1.default.NOT_FOUND, 'Offer not found');
    }
    (0, offer_party_1.resolveOfferParty)(offer, userId);
    // Conditional on isDeleted so a repeated or concurrent delete can't decrement
    // twice (Offer has no findOne hook, so findById above also finds deleted offers).
    const previous = yield offer_models_1.Offer.findOneAndUpdate({ _id: offerId, isDeleted: false }, { isDeleted: true, status: offer_constants_1.OFFER_STATUS.withdrawn });
    // A withdrawn offer was already taken off the count by withdrawOffer.
    if (previous && previous.status !== offer_constants_1.OFFER_STATUS.withdrawn) {
        yield decrementPropertyOfferCount(offer.property);
    }
    return offer_models_1.Offer.findById(offerId);
});
// Seller accepts the current terms on the table
const acceptOffer = (offerId, userId) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c;
    const session = yield mongoose_1.default.startSession();
    try {
        session.startTransaction();
        const offer = yield offer_models_1.Offer.findById(offerId)
            .populate('property')
            .populate('buyer')
            .populate('seller')
            .session(session);
        if (!offer) {
            throw new AppError_1.default(http_status_1.default.NOT_FOUND, 'Offer not found');
        }
        if (offer_constants_1.CLOSED_OFFER_STATUSES.includes(offer.status)) {
            throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'This offer is already closed or on process');
        }
        // OLD FLOW (contracts / e-signing) — disabled for now on attorney advice.
        // (NEW FLOW: the property becomes "Under Contract" only when the seller submits contract details via POST /property-contracts.)
        // await Property.findOneAndUpdate(
        //   { _id: offer.property._id },
        //   { status: STATUS.under_contact },
        //   { session },
        // )
        const offerAcceptedBy = (0, offer_party_1.resolveOfferParty)(offer, userId);
        // you can only accept terms the OTHER party proposed
        if (offer.lastActionBy === offerAcceptedBy) {
            (0, offer_party_1.logTurnRefusal)('accept', offer, userId, offerAcceptedBy);
            throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'You cannot accept your own offer — wait for the other party to respond');
        }
        // OLD FLOW (contracts / e-signing) — disabled for now on attorney advice.
        // // PDF generation happens outside the DB transaction (it's not a DB write),
        // // but if it throws, the catch block below still aborts before any writes commit
        // const [agreementMainDoc, propertyAgreementDoc] = await Promise.all([
        //   generateOfferPdf(offer),
        //   generatePropertyPdf(offer),
        // ]);
        const result = yield offer_models_1.Offer.findByIdAndUpdate(offerId, { status: offer_constants_1.OFFER_STATUS.accepted, offerAcceptedBy }, { new: true, session });
        // OLD FLOW (contracts / e-signing) — disabled for now on attorney advice.
        // await Agreement.create(
        //   [
        //     {
        //       offer: offer._id,
        //       property: offer.property._id,
        //       buyer: offer.buyer._id,
        //       seller: offer.seller._id,
        //       agreementMainDoc,
        //       propertyAgreementDoc,
        //     },
        //   ],
        //   { session },
        //
        // );
        // OLD FLOW (contracts / e-signing) — disabled for now on attorney advice.
        // // ======= notification logic =======
        // const buyer = offer?.buyer as any;
        // const seller = offer?.seller as any;
        // const property = offer?.property as any;
        //
        // const notificationPayload = {
        //   message: offerAcceptedBy === 'seller' ? `Your offer has been accepted by seller. Please add your authorized signer` : `Your offer has been accepted by buyer. Please add your authorized signer`,
        //   description: `The offer has been accepted by ${offerAcceptedBy === 'seller' ? "buyer" : "seller"} ${seller?.name} for the property  ${property?.streetAddress}, ${property?.city}, ${property?.state}, ${property?.zipCode}, ${property?.county}.`,
        //   userId: offerAcceptedBy === 'seller' ? buyer?._id?.toString() : seller?._id?.toString(),
        //   fcmToken: offerAcceptedBy === 'seller' ? buyer?.fcmToken : seller?.fcmToken,
        //   link: offerAcceptedBy === 'seller' ? `/review-sent-offer?offer=${offer?._id}` : `/user/offers-received/${offer?._id}`,
        // };
        //
        // sendNotificationMessage(notificationPayload);
        yield session.commitTransaction();
        // NEW FLOW: accept notifications, sent only after the accept is committed.
        // In-app: always the buyer; the seller too when the buyer clicked Accept.
        // Email: both parties, with the accepted terms.
        // notifyOfferAccepted never throws, so the response doesn't wait on it or fail with it.
        void (0, offer_utils_1.notifyOfferAccepted)({
            offerId: offer._id.toString(),
            acceptedBy: offerAcceptedBy,
            buyer: offer.buyer,
            seller: offer.seller,
            property: offer.property,
            terms: (_c = (_b = (_a = offer.currentTerms) === null || _a === void 0 ? void 0 : _a.toObject) === null || _b === void 0 ? void 0 : _b.call(_a)) !== null && _c !== void 0 ? _c : offer.currentTerms,
        });
        return result;
    }
    catch (error) {
        yield session.abortTransaction();
        throw error;
    }
    finally {
        session.endSession();
    }
});
// Either party rejects the current terms on the table, closing the thread
const rejectOffer = (offerId, userId) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b;
    const offer = yield offer_models_1.Offer.findById(offerId)
        .populate('property')
        .populate('buyer')
        .populate('seller');
    if (!offer) {
        throw new AppError_1.default(http_status_1.default.NOT_FOUND, 'Offer not found');
    }
    const actingAs = (0, offer_party_1.resolveOfferParty)(offer, userId);
    const offerRejectedBy = actingAs;
    if (offer_constants_1.CLOSED_OFFER_STATUSES.includes(offer.status)) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'This offer is already closed');
    }
    // you can only reject terms the OTHER party proposed —
    // rejecting your own pending offer is a withdrawal, not a rejection
    if (offer.lastActionBy === actingAs) {
        (0, offer_party_1.logTurnRefusal)('reject', offer, userId, actingAs);
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'You cannot reject your own pending offer — withdraw it instead');
    }
    const result = yield offer_models_1.Offer.findByIdAndUpdate(offerId, { status: offer_constants_1.OFFER_STATUS.rejected }, { new: true });
    // ======= notification logic =======
    const buyer = offer === null || offer === void 0 ? void 0 : offer.buyer;
    const seller = offer === null || offer === void 0 ? void 0 : offer.seller;
    const property = offer === null || offer === void 0 ? void 0 : offer.property;
    const notificationPayload = {
        message: offerRejectedBy === 'seller' ? `Your offer has been rejected by seller. ` : `Your offer has been rejected by buyer. `,
        description: `The offer has been rejected by ${offerRejectedBy === 'seller' ? "seller" : "buyer"} ${offerRejectedBy === 'seller' ? seller === null || seller === void 0 ? void 0 : seller.name : buyer === null || buyer === void 0 ? void 0 : buyer.name} for the property  ${property === null || property === void 0 ? void 0 : property.streetAddress}, ${property === null || property === void 0 ? void 0 : property.city}, ${property === null || property === void 0 ? void 0 : property.state}, ${property === null || property === void 0 ? void 0 : property.zipCode}.`,
        userId: offerRejectedBy === 'seller' ? (_a = buyer === null || buyer === void 0 ? void 0 : buyer._id) === null || _a === void 0 ? void 0 : _a.toString() : (_b = seller === null || seller === void 0 ? void 0 : seller._id) === null || _b === void 0 ? void 0 : _b.toString(),
        fcmToken: offerRejectedBy === 'seller' ? buyer === null || buyer === void 0 ? void 0 : buyer.fcmToken : seller === null || seller === void 0 ? void 0 : seller.fcmToken,
        link: offerRejectedBy === 'seller' ? `/review-sent-offer?offer=${offer === null || offer === void 0 ? void 0 : offer._id}` : `/user/offers-received/${offer === null || offer === void 0 ? void 0 : offer._id}`,
    };
    (0, notification_utils_1.sendNotificationMessage)(notificationPayload);
    return result;
});
// The party whose terms are on the table (an offer or a counter) pulls them
// back. This closes the whole negotiation; the buyer may then make a new offer.
const withdrawOffer = (offerId, userId) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b;
    const offer = yield offer_models_1.Offer.findById(offerId)
        .populate('property')
        .populate('buyer')
        .populate('seller');
    if (!offer) {
        throw new AppError_1.default(http_status_1.default.NOT_FOUND, 'Offer not found');
    }
    const buyer = offer.buyer;
    const seller = offer.seller;
    const property = offer.property;
    const actingAs = (0, offer_party_1.resolveOfferParty)(offer, userId);
    if (offer_constants_1.CLOSED_OFFER_STATUSES.includes(offer.status)) {
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'This offer is closed and can no longer be withdrawn');
    }
    // you can only withdraw terms YOU proposed
    if (offer.lastActionBy !== actingAs) {
        (0, offer_party_1.logTurnRefusal)('withdraw', offer, userId, actingAs);
        throw new AppError_1.default(http_status_1.default.BAD_REQUEST, 'You can only withdraw your own offer');
    }
    const update = { status: offer_constants_1.OFFER_STATUS.withdrawn };
    const lastIndex = ((_b = (_a = offer.history) === null || _a === void 0 ? void 0 : _a.length) !== null && _b !== void 0 ? _b : 0) - 1;
    if (lastIndex >= 0) {
        update[`history.${lastIndex}.status`] = offer_constants_1.OFFER_STATUS.withdrawn;
    }
    // Only applies if nobody acted meanwhile: accept/reject change the status and
    // a counter by the other party flips lastActionBy (and is the only thing that
    // adds history), so lastIndex still points at the latest entry.
    const result = yield offer_models_1.Offer.findOneAndUpdate({
        _id: offerId,
        status: offer.status,
        lastActionBy: actingAs,
    }, update, { new: true });
    if (!result) {
        throw new AppError_1.default(http_status_1.default.CONFLICT, 'This offer was just updated by the other party. Reload and try again.');
    }
    // Withdrawn offers don't count toward the listing's totalOffers. The
    // conditional update above succeeds only once, so this runs once per offer.
    yield decrementPropertyOfferCount(property._id);
    // ======= notify the other party =======
    const address = (0, properties_utils_1.propertyAddress)(property === null || property === void 0 ? void 0 : property.streetAddress, property === null || property === void 0 ? void 0 : property.city, property === null || property === void 0 ? void 0 : property.state, property === null || property === void 0 ? void 0 : property.zipCode);
    const withdrawnBySeller = actingAs === 'seller';
    const actor = withdrawnBySeller ? seller : buyer;
    const recipient = withdrawnBySeller ? buyer : seller;
    const what = withdrawnBySeller ? 'counter offer' : 'offer';
    const link = withdrawnBySeller
        ? `/review-sent-offer?offer=${offerId}`
        : `/user/offers-received/${offerId}`;
    if (recipient === null || recipient === void 0 ? void 0 : recipient._id) {
        void (0, notification_utils_1.sendNotificationMessage)({
            message: `${actor === null || actor === void 0 ? void 0 : actor.name} withdrew their ${what}`,
            description: `${actor === null || actor === void 0 ? void 0 : actor.name} has withdrawn their ${what} on ${address}.`,
            userId: recipient._id.toString(),
            fcmToken: recipient.fcmToken,
            link,
        }).catch((error) => {
            console.error('Failed to notify about withdrawn offer:', error);
        });
    }
    (0, activityEmail_1.sendActivityEmail)({
        to: recipient === null || recipient === void 0 ? void 0 : recipient.email,
        userName: recipient === null || recipient === void 0 ? void 0 : recipient.name,
        subject: 'An offer was withdrawn',
        title: 'Offer Withdrawn',
        body: `${actor === null || actor === void 0 ? void 0 : actor.name} has withdrawn their ${what}. This negotiation is now closed.`,
        detailLabel: 'Property',
        detailValue: address,
        actionUrl: `${config_1.default.client_Url}${link}`,
        actionLabel: 'View Offer',
    });
    return result;
});
exports.offerService = {
    createOffer,
    counterOffer,
    getAllOffers,
    getMyOffers,
    getReceivedOffers,
    getOfferById,
    updateOffer,
    deleteOffer,
    acceptOffer,
    rejectOffer,
    withdrawOffer,
    getOfferStats
};
