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
exports.notifySaversOfPriceChange = exports.SAVED_PROPERTY_PRICE_CHANGE = void 0;
const config_1 = __importDefault(require("../../config"));
const activityEmail_1 = require("../../utils/activityEmail");
const favorite_models_1 = __importDefault(require("../favorite/favorite.models"));
const notification_model_1 = require("../notification/notification.model");
const notification_utils_1 = require("../notification/notification.utils");
const user_models_1 = require("../user/user.models");
// Users who saved a listing (Favorite) hear about every price change: an email,
// an in-app Notification and an FCM push. Called fire-and-forget from
// updateProperty after the price change is saved; never throws.
exports.SAVED_PROPERTY_PRICE_CHANGE = 'saved_property_price_change';
// A user is skipped when their latest price alert for this listing, sent within
// this window, already announced the same price (e.g. the seller saved the same
// new price twice). A different new price is always sent.
const DUPLICATE_WINDOW_MS = 60 * 60 * 1000;
// "$325,000"
const formatPrice = (amount) => {
    const value = Number(amount);
    if (!Number.isFinite(value))
        return '';
    return value.toLocaleString('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 0,
    });
};
// "street, city, state zip", each part trimmed (some saved values have trailing spaces).
const fullAddress = (property) => {
    const part = (value) => { var _a; return (_a = value === null || value === void 0 ? void 0 : value.trim()) !== null && _a !== void 0 ? _a : ''; };
    const stateZip = [part(property.state), part(property.zipCode)].filter(Boolean).join(' ');
    return [part(property.streetAddress), part(property.city), stateZip]
        .filter(Boolean)
        .join(', ');
};
// Receivers whose latest alert for this listing (within the window) had this price.
const alreadyNotified = (receiverIds, propertyId, newPrice) => __awaiter(void 0, void 0, void 0, function* () {
    const latest = yield notification_model_1.Notification.aggregate([
        {
            $match: {
                receiver: { $in: receiverIds },
                type: exports.SAVED_PROPERTY_PRICE_CHANGE,
                'metadata.propertyId': propertyId,
                createdAt: { $gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) },
            },
        },
        { $sort: { createdAt: -1 } },
        { $group: { _id: '$receiver', newPrice: { $first: '$metadata.newPrice' } } },
    ]);
    return new Set(latest.filter((entry) => entry.newPrice === newPrice).map((entry) => entry._id.toString()));
});
const notifySaversOfPriceChange = (property, previousPrice) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b;
    try {
        const propertyId = property._id.toString();
        const newPrice = formatPrice(property.listingPrice);
        if (!newPrice)
            return;
        const sellerId = (_a = property.seller) === null || _a === void 0 ? void 0 : _a.toString();
        const favorites = yield favorite_models_1.default.find({ property: propertyId }).select('user').lean();
        const saverIds = [
            ...new Set(favorites
                .map((favorite) => { var _a; return (_a = favorite.user) === null || _a === void 0 ? void 0 : _a.toString(); })
                .filter((id) => Boolean(id) && id !== sellerId)),
        ];
        if (!saverIds.length)
            return;
        const savers = yield user_models_1.User.find({
            _id: { $in: saverIds },
            isDeleted: false,
            status: { $ne: 'blocked' },
        })
            .select('name email fcmToken')
            .lean();
        if (!savers.length)
            return;
        const priceKey = String(Number(property.listingPrice));
        const skip = yield alreadyNotified(savers.map((saver) => saver._id), propertyId, priceKey);
        const address = fullAddress(property);
        const sentence = `The price of your saved property at ${address} has just changed to ${newPrice}.`;
        const link = `/properties-list/${propertyId}`;
        const siteUrl = ((_b = config_1.default.client_Url) !== null && _b !== void 0 ? _b : '').trim().replace(/\/+$/, '');
        const previous = formatPrice(previousPrice);
        const results = yield Promise.allSettled(savers
            .filter((saver) => !skip.has(saver._id.toString()))
            .map((saver) => __awaiter(void 0, void 0, void 0, function* () {
            const userId = saver._id.toString();
            // Saved first: it is also the record the duplicate check reads.
            yield (0, notification_utils_1.sendNotificationMessage)({
                message: 'Price update on a saved property',
                description: sentence,
                userId,
                fcmToken: saver.fcmToken,
                link,
                type: exports.SAVED_PROPERTY_PRICE_CHANGE,
                metadata: { propertyId, newPrice: priceKey },
            });
            // Logs its own errors; never throws.
            (0, activityEmail_1.sendActivityEmail)({
                to: saver.email,
                userName: saver.name,
                subject: `Price update on your saved property at ${address}`,
                title: 'Price Update',
                body: sentence,
                property: { address, url: `${siteUrl}${link}` },
                detailLabel: 'Previous price',
                detailValue: previous ? `was ${previous}` : '—',
                actionUrl: `${siteUrl}${link}`,
                actionLabel: 'View listing',
                secondaryAction: {
                    url: `${siteUrl}/save-properties`,
                    label: 'View saved properties',
                },
            });
        })));
        results.forEach((result) => {
            if (result.status === 'rejected') {
                console.error(`Failed to send a saved-property price alert for listing ${propertyId}:`, result.reason);
            }
        });
    }
    catch (error) {
        console.error('Failed to notify savers about a price change:', error);
    }
});
exports.notifySaversOfPriceChange = notifySaversOfPriceChange;
