import { PageKey } from './pageView.constants';

// Visits to one page on one day. Holds nothing about the visitor.
export interface IPageView {
  page: PageKey;
  date: string; // "YYYY-MM-DD" in PAGE_VIEW_TIMEZONE
  count: number;
}
