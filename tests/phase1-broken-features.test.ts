import './helpers/testEnv';
import { describe, it, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { UserRole, UserStatus, VerificationStatus } from '@prisma/client';
import app from '../src/app';
import { prisma } from '@/config/prisma.config';
import { stripeConfig } from '@/config/stripe.config';
import { JWT } from '@/utils/jwtToken';
import { buildWhereCondition } from '@/utils/prismaFilter';
import { startTestServer } from './helpers/testEnv';

describe('Phase 1 Backend broken features (TDD)', () => {
  let baseUrl = '';
  let closeServer: () => Promise<void>;

  const origUserFindUnique = prisma.user.findUnique;
  const origNotificationFindMany = prisma.notification.findMany;
  const origNotificationCount = prisma.notification.count;
  const origNotificationUpdateMany = prisma.notification.updateMany;
  const origDoctorScheduleFindMany = prisma.doctorSchedule.findMany;
  const origDoctorScheduleCount = prisma.doctorSchedule.count;
  const origDoctorScheduleFindFirst = prisma.doctorSchedule.findFirst;
  const origPatientFindUniqueOrThrow = prisma.patient.findUniqueOrThrow;
  const origDoctorFindUniqueOrThrow = prisma.doctor.findUniqueOrThrow;
  const origTransaction = prisma.$transaction;
  const origStripeCreate = stripeConfig.checkout.sessions.create;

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
    prisma.notification.findMany = origNotificationFindMany;
    prisma.notification.count = origNotificationCount;
    prisma.notification.updateMany = origNotificationUpdateMany;
    prisma.doctorSchedule.findMany = origDoctorScheduleFindMany;
    prisma.doctorSchedule.count = origDoctorScheduleCount;
    prisma.doctorSchedule.findFirst = origDoctorScheduleFindFirst;
    prisma.patient.findUniqueOrThrow = origPatientFindUniqueOrThrow;
    prisma.doctor.findUniqueOrThrow = origDoctorFindUniqueOrThrow;
    prisma.$transaction = origTransaction;
    stripeConfig.checkout.sessions.create = origStripeCreate;
  });

  const makeToken = (role: UserRole, email: string, userId: string) =>
    JWT.generateToken(
      { userId, email, role, tokenType: 'access' },
      process.env.ACCESS_TOKEN_SECRET!,
      '15m'
    );

  it('allows SHOP_MANAGER and SHOP_ASSISTANT to access notifications without 403', async () => {
    prisma.notification.findMany = (async () => []) as any;
    prisma.notification.count = (async () => 0) as any;
    prisma.notification.updateMany = (async () => ({ count: 0 })) as any;

    for (const role of [UserRole.SHOP_MANAGER, UserRole.SHOP_ASSISTANT]) {
      prisma.user.findUnique = (async () => ({
        id: `u-${role}`,
        email: `${role.toLowerCase()}@test.local`,
        role,
        status: UserStatus.ACTIVE,
      })) as any;

      const token = makeToken(role, `${role.toLowerCase()}@test.local`, `u-${role}`);
      const listRes = await fetch(`${baseUrl}/api/v1/notifications?limit=10`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(listRes.status, 200, `${role} GET /notifications should return 200`);

      const readAllRes = await fetch(`${baseUrl}/api/v1/notifications/read-all`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(readAllRes.status, 200, `${role} PATCH /notifications/read-all should return 200`);
    }
  });

  it('GET /api/v1/doctor-schedule passes pagination and exact boolean/id filters properly', async () => {
    prisma.user.findUnique = (async () => ({
      id: 'u-pat',
      email: 'pat@test.local',
      role: UserRole.PATIENT,
      status: UserStatus.ACTIVE,
    })) as any;

    let capturedArgs: any = null;
    prisma.doctorSchedule.findMany = (async (args: any) => {
      capturedArgs = args;
      return [];
    }) as any;
    prisma.doctorSchedule.count = (async () => 0) as any;

    const token = makeToken(UserRole.PATIENT, 'pat@test.local', 'u-pat');
    const res = await fetch(
      `${baseUrl}/api/v1/doctor-schedule?page=2&limit=5&isBooked=false&doctorId=doc-123`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    assert.equal(res.status, 200);
    assert.equal(capturedArgs.skip, 5, 'Expected page=2, limit=5 -> skip=5');
    assert.equal(capturedArgs.take, 5, 'Expected limit=5 -> take=5');

    const andList = capturedArgs.where?.AND || [];
    const bookedClause = andList.find((c: any) => 'isBooked' in c);
    assert.equal(bookedClause?.isBooked, false, 'isBooked must be parsed as boolean false, not contains');
    const docClause = andList.find((c: any) => 'doctorId' in c);
    assert.equal(docClause?.doctorId, 'doc-123');
  });

  it('POST /api/v1/appointment/pay-later accepts valid UUID payload and rejects invalid body', async () => {
    prisma.user.findUnique = (async () => ({
      id: 'u-pat',
      email: 'pat@test.local',
      role: UserRole.PATIENT,
      status: UserStatus.ACTIVE,
    })) as any;

    prisma.patient.findUniqueOrThrow = (async () => ({ id: 'pat-1', email: 'pat@test.local' })) as any;
    prisma.doctor.findUniqueOrThrow = (async () => ({
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Test Doctor',
      appointmentFee: 1500,
      isDeleted: false,
      verificationStatus: VerificationStatus.VERIFIED,
    })) as any;
    prisma.doctorSchedule.findFirst = (async () => ({
      doctorId: '11111111-1111-4111-8111-111111111111',
      scheduleId: '22222222-2222-4222-8222-222222222222',
      isBooked: false,
    })) as any;

    prisma.$transaction = (async (cb: any) => {
      const tx = {
        appointment: {
          create: async () => ({
            id: 'appt-1',
            patient: { email: 'pat@test.local', name: 'Pat' },
            doctor: { email: 'doc@test.local', name: 'Doc' },
            schedule: { startDateTime: new Date() },
          }),
        },
        doctorSchedule: { update: async () => ({}) },
        payment: { create: async () => ({ id: 'pay-1' }) },
      };
      return cb(tx);
    }) as any;

    prisma.appointment.findUnique = (async () => null) as any;

    const token = makeToken(UserRole.PATIENT, 'pat@test.local', 'u-pat');

    const badRes = await fetch(`${baseUrl}/api/v1/appointment/pay-later`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(badRes.status, 400, 'Empty pay-later body should fail validation with 400');

    const goodRes = await fetch(`${baseUrl}/api/v1/appointment/pay-later`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        doctorId: '11111111-1111-4111-8111-111111111111',
        scheduleId: '22222222-2222-4222-8222-222222222222',
      }),
    });
    assert.equal(goodRes.status, 200, 'Valid doctorId/scheduleId pay-later payload must succeed');
  });

  it('buildWhereCondition uses boolean/exact match for booleans and enums instead of contains', () => {
    const where = buildWhereCondition(['title'], {
      isRead: 'true',
      status: 'COMPLETED',
      paymentStatus: 'PAID',
      type: 'APPOINTMENT_BOOKED',
      role: 'DOCTOR',
    });

    const andList = where.AND || [];
    assert.deepEqual(
      andList.find((c: any) => 'isRead' in c),
      { isRead: true }
    );
    assert.deepEqual(
      andList.find((c: any) => 'status' in c),
      { status: 'COMPLETED' }
    );
    assert.deepEqual(
      andList.find((c: any) => 'paymentStatus' in c),
      { paymentStatus: 'PAID' }
    );
    assert.deepEqual(
      andList.find((c: any) => 'type' in c),
      { type: 'APPOINTMENT_BOOKED' }
    );
    assert.deepEqual(
      andList.find((c: any) => 'role' in c),
      { role: 'DOCTOR' }
    );
  });

  it('POST /api/v1/appointment uses BDT currency consistently with Stripe', async () => {
    prisma.user.findUnique = (async () => ({
      id: 'u-pat',
      email: 'pat@test.local',
      role: UserRole.PATIENT,
      status: UserStatus.ACTIVE,
    })) as any;
    prisma.patient.findUniqueOrThrow = (async () => ({ id: 'pat-1', email: 'pat@test.local' })) as any;
    prisma.doctor.findUniqueOrThrow = (async () => ({
      id: 'doc-1',
      name: 'Test Doctor',
      appointmentFee: 1500,
      isDeleted: false,
    })) as any;
    prisma.doctorSchedule.findFirst = (async () => ({
      doctorId: 'doc-1',
      scheduleId: 'sched-1',
      isBooked: false,
    })) as any;

    let capturedCurrency = '';
    (stripeConfig.checkout.sessions as any).create = async (params: any) => {
      capturedCurrency = params.line_items?.[0]?.price_data?.currency;
      return { url: 'https://checkout.stripe.test/session' };
    };

    prisma.$transaction = (async (cb: any) => {
      const tx = {
        appointment: {
          create: async () => ({ id: 'appt-1' }),
        },
        doctorSchedule: { update: async () => ({}) },
        payment: { create: async () => ({ id: 'pay-1' }) },
      };
      return cb(tx);
    }) as any;
    prisma.appointment.findUnique = (async () => null) as any;

    const token = makeToken(UserRole.PATIENT, 'pat@test.local', 'u-pat');
    const res = await fetch(`${baseUrl}/api/v1/appointment`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ doctorId: 'doc-1', scheduleId: 'sched-1' }),
    });
    assert.equal(res.status, 201);
    assert.equal(capturedCurrency, 'bdt');
  });
});
