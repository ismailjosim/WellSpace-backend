import './helpers/testEnv';
import { describe, it, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { UserRole, UserStatus, VerificationStatus } from '@prisma/client';
import app from '../src/app';
import { prisma } from '@/config/prisma.config';
import openAIConfig from '@/config/openRouter.config';
import { JWT } from '@/utils/jwtToken';
import { startTestServer } from './helpers/testEnv';

describe('Public Doctor Endpoints & AI Privacy + Rate Limiting (Fix #6)', () => {
  let baseUrl = '';
  let closeServer: () => Promise<void>;

  const origDoctorFindMany = prisma.doctor.findMany;
  const origDoctorFindUnique = prisma.doctor.findUnique;
  const origDoctorCount = prisma.doctor.count;
  const origUserFindUnique = prisma.user.findUnique;
  const origOpenAiCreate = openAIConfig.chat.completions.create;

  before(async () => {
    const srv = await startTestServer(app);
    baseUrl = srv.baseUrl;
    closeServer = srv.close;
  });

  after(async () => {
    await closeServer();
  });

  afterEach(() => {
    prisma.doctor.findMany = origDoctorFindMany;
    prisma.doctor.findUnique = origDoctorFindUnique;
    prisma.doctor.count = origDoctorCount;
    prisma.user.findUnique = origUserFindUnique;
    openAIConfig.chat.completions.create = origOpenAiCreate;
  });

  const sampleDoctor = {
    id: 'doc-1',
    name: 'Dr. Test Doctor',
    email: 'private-doc@test.local',
    profilePhoto: 'https://res.cloudinary.com/demo/image/upload/doc.jpg',
    contactNumber: '+8801700000001',
    address: 'Secret Home Address 123',
    registrationNumber: 'BMDC-99999',
    experience: 10,
    gender: 'MALE',
    appointmentFee: 1000,
    qualification: 'MBBS, MD',
    currentWorkingPlace: 'Dhaka Medical',
    averageRating: 4.8,
    designation: 'Consultant',
    isDeleted: false,
    verificationStatus: VerificationStatus.VERIFIED,
    licenseDocumentUrl: 'https://res.cloudinary.com/demo/license.pdf',
    degreeDocumentUrl: 'https://res.cloudinary.com/demo/degree.pdf',
    rejectionReason: null,
    verifiedAt: new Date(),
    verifiedBy: 'admin-1',
    doctorSpecialties: [{ specialties: { id: 'sp-1', title: 'Cardiology', icon: 'icon.png' } }],
    doctorSchedules: [],
    reviews: [],
  };

  it('GET /api/v1/doctor forces VERIFIED status and strips private PII/docs for public requests', async () => {
    let capturedWhere: any = null;
    prisma.doctor.findMany = (async (args: any) => {
      capturedWhere = args?.where;
      return [sampleDoctor];
    }) as any;
    prisma.doctor.count = (async () => 1) as any;

    const res = await fetch(`${baseUrl}/api/v1/doctor?verificationStatus=PENDING`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as any;

    const verifiedCondition = capturedWhere?.AND?.find((c: any) => c.verificationStatus);
    assert.equal(verifiedCondition?.verificationStatus, VerificationStatus.VERIFIED);

    const doc = body.data[0];
    assert.equal(doc.name, 'Dr. Test Doctor');
    assert.equal('email' in doc, false);
    assert.equal('contactNumber' in doc, false);
    assert.equal('address' in doc, false);
    assert.equal('registrationNumber' in doc, false);
    assert.equal('licenseDocumentUrl' in doc, false);
    assert.equal('degreeDocumentUrl' in doc, false);
  });

  it('GET /api/v1/doctor allows ADMIN to view full doctor fields & verification status', async () => {
    prisma.user.findUnique = (async () => ({
      id: 'u-admin',
      email: 'admin@test.local',
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
    })) as any;
    prisma.doctor.findMany = (async () => [sampleDoctor]) as any;
    prisma.doctor.count = (async () => 1) as any;

    const adminToken = JWT.generateToken(
      { userId: 'u-admin', email: 'admin@test.local', role: UserRole.ADMIN, tokenType: 'access' },
      process.env.ACCESS_TOKEN_SECRET!,
      '15m'
    );

    const res = await fetch(`${baseUrl}/api/v1/doctor`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as any;
    assert.equal(body.data[0].email, 'private-doc@test.local');
    assert.equal(body.data[0].licenseDocumentUrl, 'https://res.cloudinary.com/demo/license.pdf');
  });

  it('GET /api/v1/doctor/:id hides unverified doctors and strips private fields for public requests', async () => {
    prisma.doctor.findUnique = (async () => ({
      ...sampleDoctor,
      verificationStatus: VerificationStatus.PENDING,
    })) as any;

    const unverifiedRes = await fetch(`${baseUrl}/api/v1/doctor/doc-1`);
    assert.equal(unverifiedRes.status, 404);

    prisma.doctor.findUnique = (async () => sampleDoctor) as any;
    const verifiedRes = await fetch(`${baseUrl}/api/v1/doctor/doc-1`);
    assert.equal(verifiedRes.status, 200);
    const body = (await verifiedRes.json()) as any;
    assert.equal('email' in body.data, false);
    assert.equal('contactNumber' in body.data, false);
    assert.equal('address' in body.data, false);
    assert.equal('registrationNumber' in body.data, false);
    assert.equal('licenseDocumentUrl' in body.data, false);
    assert.equal('degreeDocumentUrl' in body.data, false);
  });

  it('POST /api/v1/doctor/suggestion excludes private data from AI prompt & response and rate-limits', async () => {
    prisma.doctor.findMany = (async () => [sampleDoctor]) as any;

    let capturedPrompt = '';
    (openAIConfig.chat.completions as any).create = async (params: any) => {
      capturedPrompt = JSON.stringify(params.messages);
      return {
        choices: [
          {
            message: {
              content: JSON.stringify({
                recommendedDoctors: [{ id: 'doc-1' }],
                reasoning: 'Cardiology match',
              }),
            },
          },
        ],
      };
    };

    const res = await fetch(`${baseUrl}/api/v1/doctor/suggestion`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ symptoms: 'persistent chest pain and shortness of breath' }),
    });
    assert.equal(res.status, 200);
    assert.ok(
      res.headers.get('ratelimit-limit'),
      'Expected RateLimit-Limit header on POST /doctor/suggestion'
    );

    assert.equal(capturedPrompt.includes('private-doc@test.local'), false);
    assert.equal(capturedPrompt.includes('+8801700000001'), false);
    assert.equal(capturedPrompt.includes('Secret Home Address'), false);
    assert.equal(capturedPrompt.includes('BMDC-99999'), false);
    assert.equal(capturedPrompt.includes('license.pdf'), false);

    const body = (await res.json()) as any;
    const rec = body.data.recommendedDoctors[0];
    assert.equal('email' in rec, false);
    assert.equal('contactNumber' in rec, false);
    assert.equal('address' in rec, false);
    assert.equal('registrationNumber' in rec, false);
  });
});
