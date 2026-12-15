import { model, Schema } from 'mongoose';
import { PAGE_KEYS } from './pageView.constants';
import { IPageView } from './pageView.interface';

const pageViewSchema = new Schema<IPageView>(
  {
    page: { type: String, enum: PAGE_KEYS, required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    count: { type: Number, required: true },
  },
  { versionKey: false },
);

// One counter per page per day. The unique index also keeps two first visits
// at the same moment from creating two counters.
pageViewSchema.index({ page: 1, date: 1 }, { unique: true });

export const PageView = model<IPageView>('PageView', pageViewSchema);
