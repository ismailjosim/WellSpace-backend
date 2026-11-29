-- Rename Prescription to prescriptions safely to preserve existing data
ALTER TABLE "Prescription" RENAME TO "prescriptions";

-- Rename primary key and foreign key constraints
ALTER TABLE "prescriptions" RENAME CONSTRAINT "Prescription_pkey" TO "prescriptions_pkey";
ALTER TABLE "prescriptions" RENAME CONSTRAINT "Prescription_appointmentId_fkey" TO "prescriptions_appointmentId_fkey";
ALTER TABLE "prescriptions" RENAME CONSTRAINT "Prescription_doctorId_fkey" TO "prescriptions_doctorId_fkey";
ALTER TABLE "prescriptions" RENAME CONSTRAINT "Prescription_patientId_fkey" TO "prescriptions_patientId_fkey";

-- Create unique indexes on prescriptions
CREATE UNIQUE INDEX "prescriptions_appointmentId_key" ON "prescriptions"("appointmentId");
CREATE UNIQUE INDEX "prescriptions_followUpAppointmentId_key" ON "prescriptions"("followUpAppointmentId");

-- Create indexes on prescriptions
CREATE INDEX "prescriptions_patientId_createdAt_idx" ON "prescriptions"("patientId", "createdAt");
CREATE INDEX "prescriptions_doctorId_createdAt_idx" ON "prescriptions"("doctorId", "createdAt");
CREATE INDEX "prescriptions_followUpDate_followUpStatus_idx" ON "prescriptions"("followUpDate", "followUpStatus");

-- AlterTable: set default CURRENT_TIMESTAMP for updatedAt
ALTER TABLE "admins" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "appointments" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "chat_rooms" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "consultation_sessions" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "doctor_schedules" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "doctors" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "medical_reports" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "notifications" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "patient_health_data" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "patients" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "payments" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "prescriptions" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "reviews" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "schedules" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "specialties" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "system_settings" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "users" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;

-- Create performance composite indexes
CREATE INDEX "appointments_patientId_createdAt_idx" ON "appointments"("patientId", "createdAt");
CREATE INDEX "appointments_doctorId_status_idx" ON "appointments"("doctorId", "status");
CREATE INDEX "appointments_status_paymentStatus_idx" ON "appointments"("status", "paymentStatus");
CREATE INDEX "appointments_scheduleId_idx" ON "appointments"("scheduleId");

CREATE INDEX "doctor_schedules_doctorId_isBooked_idx" ON "doctor_schedules"("doctorId", "isBooked");
CREATE INDEX "doctor_schedules_scheduleId_isBooked_idx" ON "doctor_schedules"("scheduleId", "isBooked");

CREATE INDEX "doctors_averageRating_idx" ON "doctors"("averageRating");
CREATE INDEX "doctors_isDeleted_idx" ON "doctors"("isDeleted");
CREATE INDEX "doctors_verificationStatus_idx" ON "doctors"("verificationStatus");

CREATE INDEX "patients_isDeleted_idx" ON "patients"("isDeleted");

CREATE INDEX "reviews_doctorId_rating_idx" ON "reviews"("doctorId", "rating");
CREATE INDEX "reviews_patientId_idx" ON "reviews"("patientId");

CREATE INDEX "schedules_startDateTime_endDateTime_idx" ON "schedules"("startDateTime", "endDateTime");
