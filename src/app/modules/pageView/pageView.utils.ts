import httpStatus from 'http-status';
import AppError from '../../error/AppError';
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

// A calendar day that exists, as "YYYY-MM-DD" (2026-02-31 doesn't). UTC here
// only checks the calendar; the day itself is never converted.
const isRealDay = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

// Optional ?from=&to= date filter: days in PAGE_VIEW_TIMEZONE, both included,
// compared with PageView.date as text. null = no filter (all time).
export const readPageViewRange = ({ from, to }: Record<string, unknown>) => {
  if (from === undefined && to === undefined) return null;
  if (from === undefined || to === undefined) {
    throw new AppError(httpStatus.BAD_REQUEST, 'from and to must be sent together');
  }
  if (!isRealDay(from)) {
    throw new AppError(httpStatus.BAD_REQUEST, 'from must be a real date in YYYY-MM-DD format');
  }
  if (!isRealDay(to)) {
    throw new AppError(httpStatus.BAD_REQUEST, 'to must be a real date in YYYY-MM-DD format');
  }
  if (from > to) {
    throw new AppError(httpStatus.BAD_REQUEST, 'from must not be after to');
  }
  return { from, to };
};

export const isBotUserAgent = (userAgent: string | undefined) =>
  BOT_USER_AGENT.test(userAgent ?? '');
