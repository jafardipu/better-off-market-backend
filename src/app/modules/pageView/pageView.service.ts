import { PAGE_KEYS, PAGE_LABELS, PageKey } from './pageView.constants';
import { PageView } from './pageView.models';
import { pageViewDate } from './pageView.utils';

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

// All-time visits per page: every page in display order, 0 when never visited.
const getPageViewTotals = async () => {
  const rows = await PageView.aggregate<{ _id: PageKey; count: number; since: string }>([
    { $group: { _id: '$page', count: { $sum: '$count' }, since: { $min: '$date' } } },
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
    pages,
  };
};

export const pageViewService = {
  recordPageView,
  getPageViewTotals,
};
