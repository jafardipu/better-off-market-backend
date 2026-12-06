import { Types } from 'mongoose';
import config from '../../config';
import { sendActivityEmail } from '../../utils/activityEmail';
import Favorite from '../favorite/favorite.models';
import { Notification } from '../notification/notification.model';
import { sendNotificationMessage } from '../notification/notification.utils';
import { User } from '../user/user.models';
import { IProperty } from './properties.interface';

// Users who saved a listing (Favorite) hear about every price change: an email,
// an in-app Notification and an FCM push. Called fire-and-forget from
// updateProperty after the price change is saved; never throws.

export const SAVED_PROPERTY_PRICE_CHANGE = 'saved_property_price_change';

// A user is skipped when their latest price alert for this listing, sent within
// this window, already announced the same price (e.g. the seller saved the same
// new price twice). A different new price is always sent.
const DUPLICATE_WINDOW_MS = 60 * 60 * 1000;

// "$325,000"
const formatPrice = (amount: unknown) => {
    const value = Number(amount);
    if (!Number.isFinite(value)) return '';
    return value.toLocaleString('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 0,
    });
};

// "street, city, state zip", each part trimmed (some saved values have trailing spaces).
const fullAddress = (property: IProperty) => {
    const part = (value?: string) => value?.trim() ?? '';
    const stateZip = [part(property.state), part(property.zipCode)].filter(Boolean).join(' ');
    return [part(property.streetAddress), part(property.city), stateZip]
        .filter(Boolean)
        .join(', ');
};

// Receivers whose latest alert for this listing (within the window) had this price.
const alreadyNotified = async (
    receiverIds: Types.ObjectId[],
    propertyId: string,
    newPrice: string,
) => {
    const latest: { _id: Types.ObjectId; newPrice?: string }[] = await Notification.aggregate([
        {
            $match: {
                receiver: { $in: receiverIds },
                type: SAVED_PROPERTY_PRICE_CHANGE,
                'metadata.propertyId': propertyId,
                createdAt: { $gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) },
            },
        },
        { $sort: { createdAt: -1 } },
        { $group: { _id: '$receiver', newPrice: { $first: '$metadata.newPrice' } } },
    ]);

    return new Set(
        latest.filter((entry) => entry.newPrice === newPrice).map((entry) => entry._id.toString()),
    );
};

export const notifySaversOfPriceChange = async (
    property: IProperty & { _id: Types.ObjectId | string },
    previousPrice: unknown,
) => {
    try {
        const propertyId = property._id.toString();
        const newPrice = formatPrice(property.listingPrice);
        if (!newPrice) return;

        const sellerId = property.seller?.toString();
        const favorites = await Favorite.find({ property: propertyId }).select('user').lean();
        const saverIds = [
            ...new Set(
                favorites
                    .map((favorite) => favorite.user?.toString())
                    .filter((id): id is string => Boolean(id) && id !== sellerId),
            ),
        ];
        if (!saverIds.length) return;

        const savers = await User.find({
            _id: { $in: saverIds },
            isDeleted: false,
            status: { $ne: 'blocked' },
        })
            .select('name email fcmToken')
            .lean();
        if (!savers.length) return;

        const priceKey = String(Number(property.listingPrice));
        const skip = await alreadyNotified(
            savers.map((saver) => saver._id as Types.ObjectId),
            propertyId,
            priceKey,
        );

        const address = fullAddress(property);
        const sentence = `The price of your saved property at ${address} has just changed to ${newPrice}.`;
        const link = `/properties-list/${propertyId}`;
        const siteUrl = (config.client_Url ?? '').trim().replace(/\/+$/, '');
        const previous = formatPrice(previousPrice);

        const results = await Promise.allSettled(
            savers
                .filter((saver) => !skip.has(saver._id.toString()))
                .map(async (saver) => {
                    const userId = saver._id.toString();

                    // Saved first: it is also the record the duplicate check reads.
                    await sendNotificationMessage({
                        message: 'Price update on a saved property',
                        description: sentence,
                        userId,
                        fcmToken: saver.fcmToken,
                        link,
                        type: SAVED_PROPERTY_PRICE_CHANGE,
                        metadata: { propertyId, newPrice: priceKey },
                    });

                    // Logs its own errors; never throws.
                    sendActivityEmail({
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
                }),
        );

        results.forEach((result) => {
            if (result.status === 'rejected') {
                console.error(
                    `Failed to send a saved-property price alert for listing ${propertyId}:`,
                    result.reason,
                );
            }
        });
    } catch (error) {
        console.error('Failed to notify savers about a price change:', error);
    }
};
