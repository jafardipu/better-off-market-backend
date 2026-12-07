import fs from 'fs';
import path from 'path';
import config from '../../config';
import { escapeHtml } from '../../utils/activityEmail';
import { sendEmail } from '../../utils/mailSender';
import GetInTouch from '../getInTouch/getInTouch.models';
import { ensureManageToken, manageUrl, siteUrl } from '../getInTouch/getInTouch.utils';
import { IProperty } from './properties.interface';

// "New Property Matches Your Preferences": emailed to every area subscriber
// (GetInTouch) whose counties include the listing's county AND whose property
// types include its type, when an admin approves the listing (listings start
// Pending, so approval is when they go public). Template:
// public/view/new_property_match.html (from the website team; every value is
// HTML-escaped). Never throws; failures are logged.

const SUBJECT = 'New Property Matches Your Preferences';
const templatePath = path.join(__dirname, '../../../../public/view/new_property_match.html');

type Listing = IProperty & { _id: unknown };

const text = (value: unknown) => String(value ?? '').trim();

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// "Hamilton" also matches a saved "hamilton" or "Hamilton County".
const countyPattern = (county: string) => {
    const base = county.replace(/\s+county$/i, '').trim();
    return new RegExp(`^\\s*${escapeRegex(base)}(\\s+county)?\\s*$`, 'i');
};
const exactPattern = (value: string) => new RegExp(`^\\s*${escapeRegex(value)}\\s*$`, 'i');

// "$245,000"
const usd = (amount: unknown) => {
    if (amount === null || amount === undefined || amount === '') return '';
    const value = Number(amount);
    if (!Number.isFinite(value)) return '';
    return value.toLocaleString('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 0,
    });
};

// "1,450" for numeric strings/numbers; other text as typed.
const grouped = (value: unknown) => {
    const raw = text(value).replace(/,/g, '');
    if (!/^-?\d+(\.\d+)?$/.test(raw)) return text(value);
    return Number(raw).toLocaleString('en-US', { maximumFractionDigits: 2 });
};

// Same specs, order and "first 3 non-empty" rule as the website's property
// card (handlePropertiesSpecifications in the website repo).
export const listingSpecs = (propertyType: string, specs: Record<string, unknown> = {}) => {
    const baths = (Number(specs.fullBaths) || 0) + (Number(specs.halfBaths) || 0);
    const rent = usd(specs.totalRent);
    const lines: [unknown, string][] = (() => {
        switch (propertyType) {
            case 'Residential':
                return [
                    [specs.bedrooms, 'Beds'],
                    [baths || '', baths === 1 ? 'Bath' : 'Baths'],
                    [grouped(specs.sqFootage), 'Sq Ft'],
                    [specs.yearBuilt, ''],
                ];
            case 'Multi-Family':
                return [
                    [specs.totalUnits, 'Units'],
                    [rent, 'Rent'],
                    [specs.lotSize, 'Acres'],
                    [specs.yearBuilt, ''],
                ];
            case 'Commercial':
                return [
                    [specs.totalBuildings, 'Buildings'],
                    [specs.totalUnits, 'Units'],
                    [grouped(specs.totalSqFootage), 'Sq Ft'],
                    [specs.yearBuilt, ''],
                ];
            default: // Land
                return [
                    [specs.lotSize, 'Acres'],
                    [specs.totalParcels, 'Parcels'],
                ];
        }
    })();

    return lines
        .filter(([value]) => Boolean(text(value)) && text(value) !== '0')
        .slice(0, 3)
        .map(([value, suffix]) => [text(value), suffix].filter(Boolean).join(' '));
};

// "8557 Fleetwood Dr, Cincinnati, OH 45249", each part trimmed.
const listingAddress = (property: Listing) => {
    const stateZip = [text(property.state), text(property.zipCode)].filter(Boolean).join(' ');
    return [text(property.streetAddress), text(property.city), stateZip].filter(Boolean).join(', ');
};

// "Hamilton County" for the sentence (counties are stored as "Hamilton").
const countyLabel = (county: string) => (/\bcounty$/i.test(county) ? county : `${county} County`);

// photos[0] as an absolute public URL.
const photoUrl = (photo: unknown) => {
    const url = text(photo);
    if (!url || /^https?:\/\//i.test(url)) return url;
    const base = text(config.aws?.s3BaseUrl).replace(/\/+$/, '');
    return base ? `${base}/${url.replace(/^\/+/, '')}` : url;
};

export const buildNewListingEmail = (property: Listing) => {
    const listingUrl = `${siteUrl()}/properties-list/${String(property._id)}`;
    const price = usd(property.listingPrice);
    const oldPrice = usd(property.oldListingPrice);
    const arv = usd(property.arv);

    const replacements: Record<string, string> = {
        propertyType: escapeHtml(text(property.propertyType)),
        county: escapeHtml(countyLabel(text(property.county))),
        listingUrl: escapeHtml(listingUrl),
        photoUrl: escapeHtml(photoUrl(property.photos?.[0])),
        status: escapeHtml(text(property.status)),
        price: escapeHtml(price),
        oldPriceBlock:
            oldPrice && oldPrice !== price
                ? `<span style="font-size:15px;font-weight:normal;color:#8b8b8b;text-decoration:line-through;">${escapeHtml(oldPrice)}</span>`
                : '',
        arvBlock: arv
            ? `<span style="font-size:14px;font-weight:normal;color:#5c433a;">(ARV: ${escapeHtml(arv)})</span>`
            : '',
        address: escapeHtml(listingAddress(property)),
        specsLine: listingSpecs(text(property.propertyType), property.specifications as Record<string, unknown>)
            .map(escapeHtml)
            .join(' &nbsp;·&nbsp; '),
    };

    // {{manageUrl}} is left in place: it differs per subscriber (filled in by
    // notifySubscribersOfNewListing).
    // Replacer function, so "$" in prices is never read as a pattern.
    const html = Object.entries(replacements).reduce(
        (content, [placeholder, value]) =>
            content.replace(new RegExp(`{{${placeholder}}}`, 'g'), () => value),
        fs.readFileSync(templatePath, 'utf8'),
    );

    return { subject: SUBJECT, html };
};

export const notifySubscribersOfNewListing = async (property: Listing) => {
    try {
        const county = text(property.county);
        const propertyType = text(property.propertyType);
        if (!county || !propertyType) return;

        // Active subscriptions only: the find hook hides unsubscribed rows.
        const subscribers = await GetInTouch.find({
            counties: countyPattern(county),
            propertyTypes: exactPattern(propertyType),
        })
            .select('email +manageToken')
            .lean();

        // One email per address, even if older rows differ only in letter case.
        const byEmail = new Map<string, (typeof subscribers)[number]>();
        subscribers.forEach((subscriber) => {
            const email = text(subscriber.email).toLowerCase();
            if (email && !byEmail.has(email)) byEmail.set(email, subscriber);
        });
        if (!byEmail.size) return;

        const { subject, html } = buildNewListingEmail(property);
        const recipients = [...byEmail.entries()];
        const results = await Promise.allSettled(
            recipients.map(async ([to, subscriber]) => {
                // Each email carries that subscriber's own manage/unsubscribe link.
                const token = await ensureManageToken(subscriber._id, subscriber.manageToken);
                const personal = html.replace(/{{manageUrl}}/g, () => escapeHtml(manageUrl(token)));
                await sendEmail(to, subject, personal);
            }),
        );
        results.forEach((result, index) => {
            if (result.status === 'rejected') {
                console.error(`Failed to send new-listing alert to ${recipients[index][0]}:`, result.reason);
            }
        });
    } catch (error) {
        console.error('Failed to notify subscribers about a new listing:', error);
    }
};
