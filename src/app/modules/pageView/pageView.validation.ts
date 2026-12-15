import { z } from 'zod';
import { PAGE_KEYS } from './pageView.constants';

const recordPageView = z.object({
  body: z.object({
    page: z.enum(PAGE_KEYS),
  }),
});

export const pageViewValidation = {
  recordPageView,
};
