import type { Request, Response } from 'express';
import catchAsync from '@/shared/catchAsync';
import getRouteParam from '@/shared/getRouteParam';
import sendResponse from '@/shared/sendResponse';
import StatusCode from '@/utils/statusCode';
import { ConsultationService } from './consultation.service';
import { getRouteParam } from '@/shared/getRouteParam';

const getSession = catchAsync(async (req: Request, res: Response) => {
  const appointmentId = getRouteParam(req.params.appointmentId, 'appointmentId');
  const result = await ConsultationService.getOrCreateSession(appointmentId, req.user);

  sendResponse(res, {
    statusCode: StatusCode.OK,
    success: true,
    message: 'Consultation session initialized',
    data: result,
  });
});

const endSession = catchAsync(async (req: Request, res: Response) => {
  const appointmentId = getRouteParam(req.params.appointmentId, 'appointmentId');
  const { notes } = req.body;
  const result = await ConsultationService.endSession(appointmentId, req.user, notes);

  sendResponse(res, {
    statusCode: StatusCode.OK,
    success: true,
    message: 'Consultation session ended successfully',
    data: result,
  });
});

const saveNotes = catchAsync(async (req: Request, res: Response) => {
  const appointmentId = getRouteParam(req.params.appointmentId, 'appointmentId');
  const { notes } = req.body;
  const result = await ConsultationService.saveNotes(appointmentId, req.user, notes);

  sendResponse(res, {
    statusCode: StatusCode.OK,
    success: true,
    message: 'Consultation notes updated',
    data: result,
  });
});

const sendSignal = catchAsync(async (req: Request, res: Response) => {
  const appointmentId = getRouteParam(req.params.appointmentId, 'appointmentId');
  const result = await ConsultationService.sendSignal(appointmentId, req.user, req.body);

  sendResponse(res, {
    statusCode: StatusCode.OK,
    success: true,
    message: 'WebRTC signal relayed successfully',
    data: result,
  });
});

const getSignals = catchAsync(async (req: Request, res: Response) => {
  const appointmentId = getRouteParam(req.params.appointmentId, 'appointmentId');
  const since = req.query.since ? Number(req.query.since) : undefined;
  const result = await ConsultationService.getSignals(appointmentId, req.user, since);

  sendResponse(res, {
    statusCode: StatusCode.OK,
    success: true,
    message: 'WebRTC signals retrieved',
    data: result,
  });
});

export const ConsultationController = {
  getSession,
  endSession,
  saveNotes,
  sendSignal,
  getSignals,
};
