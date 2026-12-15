import { BOT_USER_AGENT, PAGE_VIEW_TIMEZONE } from './pageView.constants';

const dayFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: PAGE_VIEW_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

// "YYYY-MM-DD" in PAGE_VIEW_TIMEZONE, so a late-evening US visit counts on the
// day the visitor saw.
export const pageViewDate = (at: Date = new Date()) => {
  const parts = Object.fromEntries(
    dayFormat.formatToParts(at).map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
};

export const isBotUserAgent = (userAgent: string | undefined) =>
  BOT_USER_AGENT.test(userAgent ?? '');
