import { PAGE_KEYS, PAGE_LABELS, PageKey } from './pageView.constants';
import { PageView } from './pageView.models';
import { pageViewDate, readPageViewRange } from './pageView.utils';

const recordPageView = async (page: PageKey) => {
  const date = pageViewDate();
  const addOne = () =>
    PageView.updateOne({ page, date }, { $inc: { count: 1 } }, { upsert: true });

  try {
    await addOne();
  } catch (error) {
    // Two first visits of the day at once: the loser of the insert race hits
    // the unique index. The counter exists now, so the retry adds to it.
    if ((error as { code?: number })?.code !== 11000) throw error;
    await addOne();
  }
};

// Visits per page: every page in display order, 0 when not visited. All time,
// or only the days from..to (both included) when a range is sent.
const getPageViewTotals = async (query: Record<string, unknown> = {}) => {
  const range = readPageViewRange(query);
  // The range limits only the sum, never the rows ($match): countingSince is
  // the first day ever counted, whatever the filter.
  const count = range
    ? {
        $cond: [
          { $and: [{ $gte: ['$date', range.from] }, { $lte: ['$date', range.to] }] },
          '$count',
          0,
        ],
      }
    : '$count';
  const rows = await PageView.aggregate<{ _id: PageKey; count: number; since: string }>([
    { $group: { _id: '$page', count: { $sum: count }, since: { $min: '$date' } } },
  ]);
  const counts = new Map(rows.map(row => [row._id, row.count]));
  const pages = PAGE_KEYS.map(key => ({
    key,
    label: PAGE_LABELS[key],
    count: counts.get(key) ?? 0,
  }));

  return {
    total: pages.reduce((sum, page) => sum + page.count, 0),
    // "YYYY-MM-DD" sorts as text.
    countingSince: rows.map(row => row.since).sort()[0] ?? null,
    // The filter applied, null = all time. Always sent: the dashboard reads
    // them to confirm the filter worked.
    from: range?.from ?? null,
    to: range?.to ?? null,
    pages,
  };
};

export const pageViewService = {
  recordPageView,
  getPageViewTotals,
};
