// Website page-visit counts (admin dashboard → Analytics). Not related to
// PropertyView / Property.totalViews, which count views of one listing.

// Accepted page keys → dashboard labels, in display order. The website sends
// these keys (better-off-market, src/lib/analytics/pageView.ts). A new key must
// be live here before the website sends it: unknown keys are rejected.
export const PAGE_LABELS = {
  home: 'Home',
  browse_list: 'Browse List',
  browse_map: 'Browse Map',
  my_offers: 'My Offers',
  faq: 'FAQ',
  about_us: 'About Us',
  contact_us: 'Contact Us',
  listing: 'Listing pages',
  other: 'All other pages',
} as const;

export type PageKey = keyof typeof PAGE_LABELS;

export const PAGE_KEYS = Object.keys(PAGE_LABELS) as [PageKey, ...PageKey[]];

// A day starts and ends at midnight here.
export const PAGE_VIEW_TIMEZONE = 'America/New_York';

// Visits from these user agents aren't counted. "(?<!cu)": Cubot is a phone
// brand, not a bot.
export const BOT_USER_AGENT =
  /(?<!cu)bot|crawl|spider|slurp|headless|facebookexternalhit|meta-external|bingpreview|google-inspectiontool|mediapartners|lighthouse|pingdom/i;
