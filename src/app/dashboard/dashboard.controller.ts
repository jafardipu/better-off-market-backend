import httpStatus from "http-status";
import catchAsync from "../utils/catchAsync";
import sendResponse from "../utils/sendResponse";
import { dashboardService } from "./dashboard.service";
import { pageViewService } from "../modules/pageView/pageView.service";
import e, { Request, Response } from "express";

const getAdminProfileAnalytics = catchAsync(async (req: Request, res: Response) => {
    const result = await dashboardService.getAdminProfileAnalytics();
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: 'Admin dashboard data fetched successfully',
        data: result,
    });
});

const getPageViews = catchAsync(async (req: Request, res: Response) => {
    const result = await pageViewService.getPageViewTotals({
        from: req.query.from,
        to: req.query.to,
    });
    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: 'Page views fetched successfully',
        data: result,
    });
});

export const dashboardController = {
    getAdminProfileAnalytics,
    getPageViews,
}