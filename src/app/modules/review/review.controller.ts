import type { Request, Response } from 'express';
import catchAsync from '@/shared/catchAsync';
import sendResponse from '@/shared/sendResponse';
import StatusCode from '@/utils/statusCode';
import { ReviewService } from './review.service';
import { pick } from '@/utils/prismaFilter';

const getReviews = catchAsync(async (req: Request, res: Response) => {
  const rawDoctorId = req.query.doctorId;
  const doctorId =
    typeof rawDoctorId === 'string' && rawDoctorId.trim()
      ? rawDoctorId.trim()
      : undefined;

  const options = pick(req.query, ['page', 'limit']);
  const result = await ReviewService.getReviewsByDoctorFromDB(doctorId, {
    page: options.page as string | undefined,
    limit: options.limit as string | undefined,
  });

  sendResponse(res, {
    statusCode: StatusCode.OK,
    success: true,
    message: 'Reviews retrieved successfully!',
    data: result.data,
    meta: result.meta,
  });
});

const createReview = catchAsync(async (req: Request, res: Response) => {
  const result = await ReviewService.createReviewIntoDB(req.user, req.body);

  sendResponse(res, {
    statusCode: StatusCode.CREATED,
    success: true,
    message: 'Review created successfully!',
    data: result,
  });
});

export const ReviewController = {
  getReviews,
  createReview,
};
