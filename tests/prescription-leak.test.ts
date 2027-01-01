import './helpers/testEnv';
import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { UserRole } from '@prisma/client';
import { prisma } from '@/config/prisma.config';
import { PrescriptionService } from '@/modules/prescription/prescription.service';

describe('Prescription scoping security (Fix #1)', () => {
  const origPatientFindUnique = prisma.patient.findUnique;
  const origDoctorFindUnique = prisma.doctor.findUnique;
  const origPrescriptionFindMany = prisma.prescription.findMany;
  const origPrescriptionCount = prisma.prescription.count;

  afterEach(() => {
    prisma.patient.findUnique = origPatientFindUnique;
    prisma.doctor.findUnique = origDoctorFindUnique;
    prisma.prescription.findMany = origPrescriptionFindMany;
    prisma.prescription.count = origPrescriptionCount;
  });

  it('resolves Patient.id (not User.id/undefined) when filtering patient prescriptions', async () => {
    let capturedWhere: any = null;

    prisma.patient.findUnique = (async ({ where }: any) => {
      assert.equal(where.email, 'patient@test.local');
      return { id: 'patient-profile-uuid-1', email: 'patient@test.local', isDeleted: false };
    }) as any;

    prisma.prescription.findMany = (async ({ where }: any) => {
      capturedWhere = where;
      return [];
    }) as any;

    prisma.prescription.count = (async () => 0) as any;

    await PrescriptionService.getMyPrescriptionsFromDB(
      { userId: 'user-auth-uuid-99', email: 'patient@test.local', role: UserRole.PATIENT },
      {},
      {}
    );

    const roleBranch = capturedWhere?.AND?.find((clause: any) => 'patientId' in clause);
    assert.ok(roleBranch, 'Expected patientId filter in where.AND');
    assert.equal(roleBranch.patientId, 'patient-profile-uuid-1');
  });

  it('resolves Doctor.id (not User.id/undefined) when filtering doctor prescriptions', async () => {
    let capturedWhere: any = null;

    prisma.doctor.findUnique = (async ({ where }: any) => {
      assert.equal(where.email, 'doctor@test.local');
      return { id: 'doctor-profile-uuid-2', email: 'doctor@test.local', isDeleted: false };
    }) as any;

    prisma.prescription.findMany = (async ({ where }: any) => {
      capturedWhere = where;
      return [];
    }) as any;

    prisma.prescription.count = (async () => 0) as any;

    await PrescriptionService.getMyPrescriptionsFromDB(
      { userId: 'user-auth-uuid-88', email: 'doctor@test.local', role: UserRole.DOCTOR },
      {},
      {}
    );

    const roleBranch = capturedWhere?.AND?.find((clause: any) => 'doctorId' in clause);
    assert.ok(roleBranch, 'Expected doctorId filter in where.AND');
    assert.equal(roleBranch.doctorId, 'doctor-profile-uuid-2');
  });

  it('rejects request if JWT identity is missing or profile record does not exist', async () => {
    prisma.patient.findUnique = (async () => null) as any;
    let queriedPrescriptions = false;
    prisma.prescription.findMany = (async () => {
      queriedPrescriptions = true;
      return [];
    }) as any;
    prisma.prescription.count = (async () => 0) as any;

    await assert.rejects(
      () =>
        PrescriptionService.getMyPrescriptionsFromDB(
          { userId: 'user-without-patient', email: 'ghost@test.local', role: UserRole.PATIENT },
          {},
          {}
        ),
      (err: any) => err?.statusCode === 404 || err?.statusCode === 403 || err?.statusCode === 401
    );

    await assert.rejects(
      () =>
        PrescriptionService.getMyPrescriptionsFromDB(
          { role: UserRole.PATIENT } as any,
          {},
          {}
        ),
      (err: any) => err?.statusCode === 401 || err?.statusCode === 403
    );

    assert.equal(queriedPrescriptions, false);
  });
});
