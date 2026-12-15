import { Request, Response } from 'express';
import httpStatus from 'http-status';
import catchAsync from '../../utils/catchAsync';
import { pageViewService } from './pageView.service';
import { isBotUserAgent } from './pageView.utils';

// No body in the reply: the website ignores it.
const recordPageView = catchAsync(async (req: Request, res: Response) => {
  if (!isBotUserAgent(req.headers['user-agent'])) {
    await pageViewService.recordPageView(req.body.page);
  }
  res.status(httpStatus.NO_CONTENT).end();
});

export const pageViewController = {
  recordPageView,
};
