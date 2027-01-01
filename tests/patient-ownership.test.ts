import './helpers/testEnv';
import { describe, it, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { UserRole, UserStatus } from '@prisma/client';
import app from '../src/app';
import { prisma } from '@/config/prisma.config';
import { JWT } from '@/utils/jwtToken';
import { startTestServer } from './helpers/testEnv';

describe('/api/v1/patient/:id auth, ownership & field whitelist (Fix #3)', () => {
  let baseUrl = '';
  let closeServer: () => Promise<void>;

  const origUserFindUnique = prisma.user.findUnique;
  const origPatientFindUnique = prisma.patient.findUnique;
  const origAppointmentFindFirst = prisma.appointment.findFirst;
  const origTransaction = prisma.$transaction;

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
    prisma.patient.findUnique = origPatientFindUnique;
    prisma.appointment.findFirst = origAppointmentFindFirst;
    prisma.$transaction = origTransaction;
  });

  const makeToken = (role: UserRole, email: string, userId: string) =>
    JWT.generateToken(
      { userId, email, role, tokenType: 'access' },
      process.env.ACCESS_TOKEN_SECRET!,
      '15m'
    );

  it('rejects unauthenticated GET /api/v1/patient/:id with 401', async () => {
    const res = await fetch(`${baseUrl}/api/v1/patient/pat-1`);
    assert.equal(res.status, 401);
  });

  it('forbids a PATIENT from reading another patient profile via GET /api/v1/patient/:id', async () => {
    prisma.user.findUnique = (async () => ({
      id: 'u-p1',
      email: 'p1@test.local',
      role: UserRole.PATIENT,
      status: UserStatus.ACTIVE,
    })) as any;
    prisma.patient.findUnique = (async () => ({
      id: 'pat-2',
      email: 'other-patient@test.local',
      isDeleted: false,
      patientHealthData: null,
      medicalReport: [],
    })) as any;

    const token = makeToken(UserRole.PATIENT, 'p1@test.local', 'u-p1');
    const res = await fetch(`${baseUrl}/api/v1/patient/pat-2`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(res.status, 403);
  });

  it('forbids an unassigned DOCTOR from reading or patching a patient, but allows assigned DOCTOR', async () => {
    prisma.user.findUnique = (async () => ({
      id: 'u-doc1',
      email: 'doc1@test.local',
      role: UserRole.DOCTOR,
      status: UserStatus.ACTIVE,
    })) as any;
    prisma.patient.findUnique = (async () => ({
      id: 'pat-2',
      email: 'p2@test.local',
      isDeleted: false,
      patientHealthData: null,
      medicalReport: [],
    })) as any;

    // Unassigned
    prisma.appointment.findFirst = (async () => null) as any;

    const docToken = makeToken(UserRole.DOCTOR, 'doc1@test.local', 'u-doc1');
    const getUnassigned = await fetch(`${baseUrl}/api/v1/patient/pat-2`, {
      headers: { Authorization: `Bearer ${docToken}` },
    });
    assert.equal(getUnassigned.status, 403);

    const patchUnassigned = await fetch(`${baseUrl}/api/v1/patient/pat-2`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${docToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ isDeleted: true }),
    });
    assert.equal(patchUnassigned.status, 403);

    // Assigned doctor
    prisma.appointment.findFirst = (async () => ({ id: 'appt-1' })) as any;
    const getAssigned = await fetch(`${baseUrl}/api/v1/patient/pat-2`, {
      headers: { Authorization: `Bearer ${docToken}` },
    });
    assert.equal(getAssigned.status, 200);
  });

  it('strips non-whitelisted fields (e.g. isDeleted, email) and blocks doctor from altering patient identity', async () => {
    prisma.user.findUnique = (async () => ({
      id: 'u-p1',
      email: 'p1@test.local',
      role: UserRole.PATIENT,
      status: UserStatus.ACTIVE,
    })) as any;
    prisma.patient.findUnique = (async () => ({
      id: 'pat-1',
      email: 'p1@test.local',
      isDeleted: false,
    })) as any;

    let capturedUpdateData: any = null;
    prisma.$transaction = (async (cb: any) => {
      const tx = {
        patient: {
          update: async ({ data }: any) => {
            capturedUpdateData = data;
            return { id: 'pat-1', ...data };
          },
          findUnique: async () => ({ id: 'pat-1', name: 'Updated Name' }),
        },
        patientHealthData: { upsert: async () => ({}) },
        medicalReport: { create: async () => ({}) },
      };
      return cb(tx);
    }) as any;

    const patToken = makeToken(UserRole.PATIENT, 'p1@test.local', 'u-p1');
    const res = await fetch(`${baseUrl}/api/v1/patient/pat-1`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${patToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Updated Name',
        isDeleted: true,
        email: 'hacked@test.local',
        id: 'forged-id',
      }),
    });

    assert.equal(res.status, 200);
    assert.equal(capturedUpdateData.name, 'Updated Name');
    assert.equal('isDeleted' in capturedUpdateData, false);
    assert.equal('email' in capturedUpdateData, false);
    assert.equal('id' in capturedUpdateData, false);

    // Doctor cannot modify patient identity fields like name/address on assigned patient
    prisma.user.findUnique = (async () => ({
      id: 'u-doc1',
      email: 'doc1@test.local',
      role: UserRole.DOCTOR,
      status: UserStatus.ACTIVE,
    })) as any;
    prisma.appointment.findFirst = (async () => ({ id: 'appt-1' })) as any;

    const docToken = makeToken(UserRole.DOCTOR, 'doc1@test.local', 'u-doc1');
    const docIdentityAttempt = await fetch(`${baseUrl}/api/v1/patient/pat-1`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${docToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Hijacked Name', isDeleted: true }),
    });
    assert.equal(docIdentityAttempt.status, 403);
  });
});
