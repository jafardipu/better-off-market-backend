
import { PipelineStage, Types } from 'mongoose';
import { Offer } from '../modules/offer/offer.models';
import { STATUS } from '../modules/properties/properties.constants';
import { Property } from '../modules/properties/properties.models';
import { PropertyView } from '../modules/PropertyView/PropertyView.model';
import { USER_ROLE } from '../modules/user/user.constants';
import { User } from '../modules/user/user.models';
import Favorite from '../modules/favorite/favorite.models';
import { buildPropertyLabel } from '../modules/user/user.utils';
import { OFFER_STATUS } from '../modules/offer/offer.constants';

type TTopListing = {
    _id: Types.ObjectId;
    count: number;
    property: Parameters<typeof buildPropertyLabel>[0];
};

// Top 5 listings by number of views/saves. Deleted listings (soft-deleted, or
// gone from the database) are dropped BEFORE $limit, so the next listing takes
// their place.
const topListingStages: PipelineStage[] = [
    { $group: { _id: '$property', count: { $sum: 1 } } },
    {
        $lookup: {
            from: Property.collection.collectionName,
            localField: '_id',
            foreignField: '_id',
            as: 'property',
        },
    },
    { $unwind: '$property' },
    { $match: { 'property.isDeleted': { $ne: true } } },
    // _id keeps the order stable when counts are equal.
    { $sort: { count: -1, _id: 1 } },
    { $limit: 5 },
    {
        $project: {
            count: 1,
            'property.propertyType': 1,
            'property.streetAddress': 1,
            'property.city': 1,
            'property.state': 1,
        },
    },
];

const toTopListing = ({ _id, count, property }: TTopListing) => ({
    propertyId: _id.toString(),
    label: buildPropertyLabel(property),
    count,
});

const getAdminProfileAnalytics = async () => {
    const [
        totalUsers,
        totalActiveListing,
        totalListing,
        totalOffer,
        topViewedAgg,
        topSavedAgg,
        offerStatusAgg
    ] = await Promise.all([
        User.countDocuments({
            isDeleted: false,
            role: USER_ROLE.user,
        }),
        Property.countDocuments({
            status: { $in: [STATUS.active, STATUS.under_contact] },
            isDeleted: false,
        }),
        Property.countDocuments({
            isDeleted: false,
        }),
        Offer.countDocuments({
            isDeleted: false,
        }),
        PropertyView.aggregate<TTopListing>(topListingStages),
        Favorite.aggregate<TTopListing>([
            { $match: { isDeleted: false } },
            ...topListingStages,
        ]),
        Offer.aggregate([
            { $match: { isDeleted: false } },
            { $group: { _id: '$status', count: { $sum: 1 } } },
        ]) as Promise<{ _id: string; count: number }[]>,
    ]);

    const topViewedProperties = topViewedAgg.map(toTopListing);
    const topSavedProperties = topSavedAgg.map(toTopListing);

    // Offer Conversion — accepted / pending / rejected / withdrawn
    const offerCountMap = new Map(offerStatusAgg.map((o) => [o._id, o.count]));

    const offerConversion = {
        accepted: offerCountMap.get(OFFER_STATUS.accepted) || 0,
        pending:
            (offerCountMap.get(OFFER_STATUS.pending) || 0) +
            (offerCountMap.get(OFFER_STATUS.countered) || 0),
        rejected: offerCountMap.get(OFFER_STATUS.rejected) || 0,
        withdrawn: offerCountMap.get(OFFER_STATUS.withdrawn) || 0,
    };

    return {
        totalUsers,
        totalActiveListing,
        totalListing,
        totalOffer,
        topViewedProperties,
        topSavedProperties,
        offerConversion
    };
};
export const dashboardService = {
    getAdminProfileAnalytics,
};