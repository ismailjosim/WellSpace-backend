import './helpers/testEnv';
import { describe, it, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { AppointmentStatus, UserRole, UserStatus } from '@prisma/client';
import app from '../src/app';
import { prisma } from '@/config/prisma.config';
import { JWT } from '@/utils/jwtToken';
import { startTestServer } from './helpers/testEnv';

describe('Consultation end/notes ownership & Schedule delete RBAC (Fix #4 & #7)', () => {
  let baseUrl = '';
  let closeServer: () => Promise<void>;

  const origUserFindUnique = prisma.user.findUnique;
  const origAppointmentFindUnique = prisma.appointment.findUnique;
  const origAppointmentUpdate = prisma.appointment.update;
  const origSessionFindUnique = prisma.consultationSession.findUnique;
  const origSessionUpsert = prisma.consultationSession.upsert;
  const origSessionUpdate = prisma.consultationSession.update;
  const origScheduleDelete = prisma.schedule.delete;
  const origMedicineOrderFindFirst = prisma.medicineOrder.findFirst;

  before(async () => {
    const srv = await startTestServer(app);
    baseUrl = srv.baseUrl;
    closeServer = srv.close;
  });

  after(async () => {
    await closeServer();
  });

  afterEach(() => {
    prisma.user.findUnique = origUserFindUnique;
    prisma.appointment.findUnique = origAppointmentFindUnique;
    prisma.appointment.update = origAppointmentUpdate;
    prisma.consultationSession.findUnique = origSessionFindUnique;
    prisma.consultationSession.upsert = origSessionUpsert;
    prisma.consultationSession.update = origSessionUpdate;
    prisma.schedule.delete = origScheduleDelete;
    prisma.medicineOrder.findFirst = origMedicineOrderFindFirst;
  });

  const makeToken = (role: UserRole, email: string, userId: string) =>
    JWT.generateToken(
      { userId, email, role, tokenType: 'access' },
      process.env.ACCESS_TOKEN_SECRET!,
      '15m'
    );

  it('forbids another doctor from ending or saving notes on someone else consultation', async () => {
    prisma.user.findUnique = (async () => ({
      id: 'u-other-doc',
      email: 'other-doc@test.local',
      role: UserRole.DOCTOR,
      status: UserStatus.ACTIVE,
    })) as any;

    prisma.appointment.findUnique = (async () => ({
      id: 'appt-1',
      status: AppointmentStatus.INPROGRESS,
      patient: { email: 'pat@test.local', patientHealthData: null, medicalReport: [] },
      doctor: { email: 'owner-doc@test.local' },
      schedule: {},
    })) as any;

    let sessionMutated = false;
    prisma.consultationSession.upsert = (async () => {
      sessionMutated = true;
      return {};
    }) as any;
    prisma.consultationSession.update = (async () => {
      sessionMutated = true;
      return {};
    }) as any;

    const otherDocToken = makeToken(UserRole.DOCTOR, 'other-doc@test.local', 'u-other-doc');

    const endRes = await fetch(`${baseUrl}/api/v1/consultation-session/appt-1/end`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${otherDocToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes: 'tampered' }),
    });
    assert.equal(endRes.status, 403);

    const notesRes = await fetch(`${baseUrl}/api/v1/consultation-session/appt-1/notes`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${otherDocToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes: 'tampered' }),
    });
    assert.equal(notesRes.status, 403);
    assert.equal(sessionMutated, false);
  });

  it('restricts DELETE /api/v1/schedule/:id to ADMIN and SUPER_ADMIN only', async () => {
    let deleted = false;
    prisma.schedule.delete = (async () => {
      deleted = true;
      return { id: 'sched-1' };
    }) as any;

    for (const [role, email] of [
      [UserRole.PATIENT, 'p@test.local'],
      [UserRole.DOCTOR, 'd@test.local'],
    ] as const) {
      prisma.user.findUnique = (async () => ({
        id: `u-${role}`,
        email,
        role,
        status: UserStatus.ACTIVE,
      })) as any;

      const token = makeToken(role, email, `u-${role}`);
      const res = await fetch(`${baseUrl}/api/v1/schedule/sched-1`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(res.status, 403, `${role} must not delete master schedules`);
    }
    assert.equal(deleted, false);

    prisma.user.findUnique = (async () => ({
      id: 'u-admin',
      email: 'admin@test.local',
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
    })) as any;
    const adminToken = makeToken(UserRole.ADMIN, 'admin@test.local', 'u-admin');
    const adminRes = await fetch(`${baseUrl}/api/v1/schedule/sched-1`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminRes.status, 200);
    assert.equal(deleted, true);
  });

  it('applies paymentLimiter on POST /api/v1/medicine/orders/:id/pay', async () => {
    prisma.user.findUnique = (async () => ({
      id: 'u-p1',
      email: 'p1@test.local',
      role: UserRole.PATIENT,
      status: UserStatus.ACTIVE,
    })) as any;
    prisma.medicineOrder.findFirst = (async () => null) as any;

    const token = makeToken(UserRole.PATIENT, 'p1@test.local', 'u-p1');
    const res = await fetch(`${baseUrl}/api/v1/medicine/orders/order-1/pay`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.ok(
      res.headers.get('ratelimit-limit'),
      'Expected RateLimit-Limit header from paymentLimiter on medicine order payment'
    );
  });
});
