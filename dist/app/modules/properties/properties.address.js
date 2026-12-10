"use strict";
// The street field must hold only the street. Some listings were saved with the
// whole address typed in ("123 Cedar Gate Dr, Cincinnati, OH 45249"), which
// shows the city, state and ZIP twice wherever street + city + state + zip are
// joined (dashboard, app, emails).
//
// This is a port of the website's src/utils/formatListingAddress.ts
// (isCityStateZipPart / cleanStreetAddress / streetHasCityStateZip): keep them
// identical so the website and the API accept and reject the same addresses.
Object.defineProperty(exports, "__esModule", { value: true });
exports.streetHasCityStateZip = exports.cleanStreetAddress = exports.STREET_ADDRESS_ONLY_MESSAGE = void 0;
exports.STREET_ADDRESS_ONLY_MESSAGE = 'Enter only the street (e.g. 123 Main St). City, state and ZIP go in their own fields.';
const norm = (value) => (value !== null && value !== void 0 ? value : '').trim().replace(/\.$/, '').toLowerCase();
// True when a comma-separated piece of a street address is really the city,
// state, ZIP or country ("Cincinnati", "OH", "OH 45249", "45249", "USA").
const isCityStateZipPart = (piece, { city, state, zipCode }) => {
    const p = norm(piece);
    if (!p)
        return true;
    if (p === norm(city) || p === norm(state) || p === norm(zipCode))
        return true;
    if (p === 'usa' || p === 'us' || p === 'united states')
        return true;
    // "OH 45249", "Ohio 45249-1234", "45249"
    if (/^([a-z .]+ )?\d{5}(-\d{4})?$/.test(p))
        return true;
    // A two-letter state on its own: "OH"
    if (/^[a-z]{2}$/.test(p))
        return true;
    // "Cincinnati OH 45249" (no comma between city and state)
    if (norm(city) && p.startsWith(norm(city) + ' ') && /\d{5}(-\d{4})?$/.test(p))
        return true;
    return false;
};
// The street part only: drops every comma-separated piece after the first that
// is the city, state, ZIP or country; keeps others ("123 Main St, Apt 4").
const cleanStreetAddress = (streetAddress, parts = {}) => {
    const [first = '', ...rest] = (streetAddress !== null && streetAddress !== void 0 ? streetAddress : '').split(',');
    return [first, ...rest.filter((piece) => !isCityStateZipPart(piece, parts))]
        .map((piece) => piece.trim())
        .filter(Boolean)
        .join(', ');
};
exports.cleanStreetAddress = cleanStreetAddress;
// True when the street field also holds the city, state, ZIP or country.
const streetHasCityStateZip = (streetAddress, parts = {}) => {
    const [, ...rest] = (streetAddress !== null && streetAddress !== void 0 ? streetAddress : '').split(',');
    return rest.some((piece) => piece.trim() && isCityStateZipPart(piece, parts));
};
exports.streetHasCityStateZip = streetHasCityStateZip;
