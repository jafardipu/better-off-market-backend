import { Router } from 'express';
import validateRequest from '../../middleware/validateRequest';
import { pageViewController } from './pageView.controller';
import { pageViewValidation } from './pageView.validation';

const router = Router();

// Public: the website sends one per page open. The totals are admin-only, at
// GET /dashboard/page-views.
router.post(
  '/',
  validateRequest(pageViewValidation.recordPageView),
  pageViewController.recordPageView,
);

export const pageViewRoutes = router;
