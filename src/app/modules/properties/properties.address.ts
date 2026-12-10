// The street field must hold only the street. Some listings were saved with the
// whole address typed in ("123 Cedar Gate Dr, Cincinnati, OH 45249"), which
// shows the city, state and ZIP twice wherever street + city + state + zip are
// joined (dashboard, app, emails).
//
// This is a port of the website's src/utils/formatListingAddress.ts
// (isCityStateZipPart / withoutTrailing / cleanStreetAddress /
// streetHasCityStateZip): keep them identical so the website and the API
// accept and reject the same addresses. streetEndsWithCityStateZip is
// backend-only (review lists).

type AddressParts = {
    city?: string | null;
    state?: string | null;
    zipCode?: string | null;
};

export const STREET_ADDRESS_ONLY_MESSAGE =
    'Enter only the street (e.g. 123 Main St). City, state and ZIP go in their own fields.';

const norm = (value?: string | null) =>
    (value ?? '').trim().replace(/\.$/, '').toLowerCase();

// True when a comma-separated piece of a street address is really the city,
// state, ZIP or country ("Cincinnati", "OH", "OH 45249", "45249", "USA").
const isCityStateZipPart = (piece: string, { city, state, zipCode }: AddressParts) => {
    const p = norm(piece);
    if (!p) return true;
    if (p === norm(city) || p === norm(state) || p === norm(zipCode)) return true;
    if (p === 'usa' || p === 'us' || p === 'united states') return true;
    // "OH 45249", "Ohio 45249-1234", "45249"
    if (/^([a-z .]+ )?\d{5}(-\d{4})?$/.test(p)) return true;
    // A two-letter state on its own: "OH"
    if (/^[a-z]{2}$/.test(p)) return true;
    // "Cincinnati OH 45249" (no comma between city and state)
    if (norm(city) && p.startsWith(norm(city) + ' ') && /\d{5}(-\d{4})?$/.test(p)) return true;
    return false;
};

/** `text` without `word` at its end (whole words, any case), or null. */
const withoutTrailing = (text: string, word?: string | null) => {
    const w = norm(word);
    if (!w) return null;
    const t = text.trimEnd();
    if (t.length <= w.length || t.toLowerCase().slice(-w.length - 1) !== ` ${w}`) return null;
    return t.slice(0, -w.length - 1).trimEnd();
};

// The street part only. Some listings were saved with the whole address typed
// into the street field, which showed the city, state and ZIP twice:
//   "2901 Flemming Rd, Middletown, OH 45042"
//   "9227 Cedar Gate Dr Loveland, OH 45140"   (no comma before the city)
//   "9227 Cedar Gate Dr Loveland OH 45140"    (no commas at all)
// Drops every comma-separated piece after the first that is the city, state,
// ZIP or country, then the listing's own ZIP, state and city from the end of
// the street. The city is only cut when a state or ZIP was found too, so a
// street that ends in the city's name ("10 Loveland") stays. Other pieces stay,
// so "123 Main St, Apt 4" is kept whole.
export const cleanStreetAddress = (streetAddress?: string | null, parts: AddressParts = {}) => {
    const [first = '', ...rest] = (streetAddress ?? '').split(',');
    const kept = rest.filter((piece) => !isCityStateZipPart(piece, parts));
    let street = first.trim();
    let pasted = kept.length < rest.filter((piece) => piece.trim()).length;

    const noZip = withoutTrailing(street, parts.zipCode);
    if (noZip) {
        street = noZip;
        pasted = true;
    }
    if (pasted) {
        const noState = withoutTrailing(street, parts.state);
        if (noState) street = noState;
        const noCity = withoutTrailing(street, parts.city);
        if (noCity) street = noCity;
    }

    return [street, ...kept]
        .map((piece) => piece.trim())
        .filter(Boolean)
        .join(', ');
};

// True when the street field also holds the city, state, ZIP or country.
export const streetHasCityStateZip = (
    streetAddress?: string | null,
    parts: AddressParts = {},
) => {
    const squash = (value: string) => value.replace(/[\s,]+/g, '').toLowerCase();
    return squash(cleanStreetAddress(streetAddress, parts)) !== squash(streetAddress ?? '');
};

// For review lists only (never used to reject or rewrite): the street still
// ends with the listing's own city, state or ZIP after cleaning, e.g.
// "10 Main St Loveland" with no state/ZIP, which cleanStreetAddress keeps.
export const streetEndsWithCityStateZip = (
    streetAddress?: string | null,
    parts: AddressParts = {},
) => {
    const street = cleanStreetAddress(streetAddress, parts);
    return [parts.city, parts.state, parts.zipCode].some(
        (word) => withoutTrailing(street, word) !== null,
    );
};
