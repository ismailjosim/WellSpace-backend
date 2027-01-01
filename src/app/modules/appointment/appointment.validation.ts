import { z } from 'zod';

const createAppointmentValidationSchema = z.object({
  doctorId: z.string().uuid('A valid doctorId is required'),
  scheduleId: z.string().uuid('A valid scheduleId is required'),
});

export const AppointmentValidation = {
  createAppointmentValidationSchema,
};
