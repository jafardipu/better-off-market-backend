
import { Request, Response } from 'express';
import catchAsync from '../../utils/catchAsync';
import { getInTouchService } from './getInTouch.service';
import sendResponse from '../../utils/sendResponse';
import { clientIp } from '../../utils/clientIp';


const createGetInTouch = catchAsync(async (req: Request, res: Response) => {
  const result = await getInTouchService.createGetInTouch(req.body, clientIp(req));
  sendResponse(res, {
    statusCode: 201,
    success: true,
    message: 'Subscribed successfully',
    data: result,
  });

});

// ---- Public manage link (the token in the URL is the credential) ----

const getManagedSubscription = catchAsync(async (req: Request, res: Response) => {
  const result = await getInTouchService.getManagedSubscription(req.params.token);
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Subscription preferences fetched successfully',
    data: result,
  });
});

const updateManagedSubscription = catchAsync(async (req: Request, res: Response) => {
  const result = await getInTouchService.updateManagedSubscription(req.params.token, req.body, clientIp(req));
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Subscription preferences updated successfully',
    data: result,
  });
});

const unsubscribeManagedSubscription = catchAsync(async (req: Request, res: Response) => {
  const result = await getInTouchService.unsubscribeManagedSubscription(req.params.token);
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'You have been unsubscribed from BetterOffMarket property alerts',
    data: result,
  });
});

const getAllGetInTouch = catchAsync(async (req: Request, res: Response) => {

  const result = await getInTouchService.getAllGetInTouch(req.query);
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Subscribers fetched successfully',
    data: result.data,
    meta: result.meta,
  });

});

const getGetInTouchById = catchAsync(async (req: Request, res: Response) => {
  const result = await getInTouchService.getGetInTouchById(req.params.id);
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'GetInTouch fetched successfully',
    data: result,
  });

});
const updateGetInTouch = catchAsync(async (req: Request, res: Response) => {
  const result = await getInTouchService.updateGetInTouch(req.params.id, req.body);
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'GetInTouch updated successfully',
    data: result,
  });

});


const deleteGetInTouch = catchAsync(async (req: Request, res: Response) => {
  const result = await getInTouchService.deleteGetInTouch(req.params.id);
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'GetInTouch deleted successfully',
    data: result,
  });

});

export const getInTouchController = {
  createGetInTouch,
  getManagedSubscription,
  updateManagedSubscription,
  unsubscribeManagedSubscription,
  getAllGetInTouch,
  getGetInTouchById,
  updateGetInTouch,
  deleteGetInTouch,
};