import httpStatus from 'http-status';
import AppError from '../../error/AppError';
import { OfferParty } from './offer.interface';

// Which side of an offer the caller is on, taken ONLY from the offer's own
// buyer/seller ids, never from the account's role (one account can both buy
// and sell). Every offer action (counter, accept, reject, withdraw, edit,
// delete) uses this, so they all agree on whose turn it is.

type IdLike = unknown;

// Works for ObjectIds, id strings and populated documents (a populated
// document's toString() is "[object Object]", so read its _id first). A
// populated ref whose user was deleted is null and matches nothing.
export const idOf = (value: IdLike): string => {
    if (value === null || value === undefined) return '';
    const withId = value as { _id?: unknown };
    const raw = typeof value === 'object' && withId._id !== undefined ? withId._id : value;
    return raw === null || raw === undefined ? '' : String(raw);
};

export const sameId = (a: IdLike, b: IdLike) => {
    const left = idOf(a);
    return left !== '' && left === idOf(b);
};

export const resolveOfferParty = (
    offer: { buyer?: IdLike; seller?: IdLike },
    userId: IdLike,
): OfferParty => {
    if (sameId(userId, offer.seller)) return 'seller';
    if (sameId(userId, offer.buyer)) return 'buyer';
    throw new AppError(httpStatus.FORBIDDEN, 'You are not a party to this offer');
};

// Logged when a turn check refuses an action, so a mismatch between what the
// caller's screen showed and what the server saw can be diagnosed.
export const logTurnRefusal = (
    action: string,
    offer: { _id?: IdLike; buyer?: IdLike; seller?: IdLike; lastActionBy?: string; status?: string },
    userId: IdLike,
    party: OfferParty,
) => {
    console.warn(
        `[offer ${action}] refused by turn check: ${JSON.stringify({
            offerId: idOf(offer._id),
            userId: idOf(userId),
            buyer: idOf(offer.buyer),
            seller: idOf(offer.seller),
            lastActionBy: offer.lastActionBy,
            status: offer.status,
            computedParty: party,
        })}`,
    );
};
