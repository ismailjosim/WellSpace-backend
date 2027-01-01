import './helpers/testEnv';
import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { UserRole, UserStatus } from '@prisma/client';
import { prisma } from '@/config/prisma.config';
import { passwordManage } from '@/utils/passwordManage';
import { AuthServices } from '@/modules/Auth/auth.services';
import { AuthPasswordServices } from '@/modules/Auth/auth.password.services';
import { AuthMfaServices } from '@/modules/Auth/auth.mfa.services';
import checkAuth from '@/middlewares/checkAuth';
import { UserServices } from '@/modules/User/user.services';
import { getMyProfileFromDB } from '@/modules/User/user.profile.services';
import { JWT } from '@/utils/jwtToken';
import speakeasy from 'speakeasy';

describe('MFA, Reset Token Isolation & Secret Stripping (Fix #2 & #7)', () => {
  const origUserFindUnique = prisma.user.findUnique;
  const origUserFindUniqueOrThrow = prisma.user.findUniqueOrThrow;
  const origUserFindMany = prisma.user.findMany;
  const origUserCount = prisma.user.count;
  const origUserUpdate = prisma.user.update;

  afterEach(() => {
    prisma.user.findUnique = origUserFindUnique;
    prisma.user.findUniqueOrThrow = origUserFindUniqueOrThrow;
    prisma.user.findMany = origUserFindMany;
    prisma.user.count = origUserCount;
    prisma.user.update = origUserUpdate;
  });

  it('rejects mfaToken in checkAuth and getMeFromDB (prevents 2FA bypass)', async () => {
    const hashedPassword = await passwordManage.hashingPassword('Secret123!');
    const mockUser = {
      id: 'user-mfa-1',
      email: 'mfa@test.local',
      password: hashedPassword,
      role: UserRole.PATIENT,
      status: UserStatus.ACTIVE,
      needPasswordChange: false,
      isMfaEnabled: true,
      mfaSecret: 'JBSWY3DPEHPK3PXP',
      mfaBackupCodes: ['hash1'],
      mfaMethod: 'TOTP',
    };

    prisma.user.findUnique = (async () => mockUser) as any;

    const loginRes = await AuthServices.loginIntoDB({
      email: 'mfa@test.local',
      password: 'Secret123!',
    });

    assert.equal(loginRes.mfaRequired, true);
    assert.ok(loginRes.mfaToken);

    // 1. checkAuth must reject mfaToken
    const middleware = checkAuth(UserRole.PATIENT);
    let capturedErr: any = null;
    await middleware(
      { headers: { authorization: `Bearer ${loginRes.mfaToken}` }, cookies: {}, query: {} } as any,
      {} as any,
      (err?: any) => {
        capturedErr = err;
      }
    );
    assert.ok(capturedErr, 'checkAuth must reject mfaToken');
    assert.equal(capturedErr.statusCode, 401);

    // 2. getMeFromDB must reject mfaToken
    await assert.rejects(
      () => AuthServices.getMeFromDB(loginRes.mfaToken),
      (err: any) => err?.statusCode === 401 || err?.name === 'JsonWebTokenError'
    );
  });

  it('rejects resetPasswordToken in checkAuth and accessToken in resetPasswordIntoDB', async () => {
    const accessToken = JWT.generateToken(
      { userId: 'user-1', email: 'u@test.local', role: UserRole.PATIENT, tokenType: 'access' },
      process.env.ACCESS_TOKEN_SECRET!,
      '15m'
    );

    // Forged/confused token using access secret must be rejected by resetPasswordIntoDB
    await assert.rejects(
      () =>
        AuthPasswordServices.resetPasswordIntoDB(accessToken, {
          email: 'u@test.local',
          password: 'NewPassword123!',
        }),
      (err: any) => err?.statusCode === 401 || err?.statusCode === 403 || err?.name === 'JsonWebTokenError'
    );

    // A genuine reset token must be rejected by checkAuth
    const resetToken = JWT.generateToken(
      {
        userId: 'user-1',
        email: 'u@test.local',
        role: UserRole.PATIENT,
        tokenType: 'reset_password',
      },
      process.env.RESET_PASSWORD_TOKEN_SECRET!,
      '15m'
    );

    prisma.user.findUnique = (async () => ({
      id: 'user-1',
      email: 'u@test.local',
      role: UserRole.PATIENT,
      status: UserStatus.ACTIVE,
    })) as any;

    const middleware = checkAuth(UserRole.PATIENT);
    let capturedErr: any = null;
    await middleware(
      { headers: { authorization: `Bearer ${resetToken}` }, cookies: {}, query: {} } as any,
      {} as any,
      (err?: any) => {
        capturedErr = err;
      }
    );
    assert.ok(capturedErr, 'checkAuth must reject resetPasswordToken');
    assert.equal(capturedErr.statusCode, 401);
  });

  it('makes mfaToken and resetPasswordToken single-use', async () => {
    const secret = speakeasy.generateSecret({ length: 20 });
    const validOtp = speakeasy.totp({ secret: secret.base32, encoding: 'base32' });
    const mfaUser = {
      id: 'user-mfa-2',
      email: 'mfa2@test.local',
      password: 'hashed',
      role: UserRole.PATIENT,
      status: UserStatus.ACTIVE,
      isMfaEnabled: true,
      mfaSecret: secret.base32,
      mfaBackupCodes: [],
      mfaMethod: 'TOTP',
    };

    prisma.user.findUniqueOrThrow = (async () => mfaUser) as any;
    prisma.user.update = (async () => mfaUser) as any;

    const mfaToken = JWT.generateToken(
      {
        userId: mfaUser.id,
        email: mfaUser.email,
        role: mfaUser.role,
        mfaRequired: true,
        tokenType: 'mfa',
      },
      process.env.MFA_TOKEN_SECRET!,
      '5m'
    );

    const first = await AuthMfaServices.mfaChallengeIntoDB(mfaToken, validOtp, false);
    assert.ok(first.accessToken);

    await assert.rejects(
      () => AuthMfaServices.mfaChallengeIntoDB(mfaToken, validOtp, false),
      (err: any) => err?.statusCode === 401
    );

    const resetToken = JWT.generateToken(
      {
        userId: 'user-rst-1',
        email: 'rst@test.local',
        role: UserRole.PATIENT,
        tokenType: 'reset_password',
      },
      process.env.RESET_PASSWORD_TOKEN_SECRET!,
      '15m'
    );

    await AuthPasswordServices.resetPasswordIntoDB(resetToken, {
      email: 'rst@test.local',
      password: 'NewPassword123!',
    });

    await assert.rejects(
      () =>
        AuthPasswordServices.resetPasswordIntoDB(resetToken, {
          email: 'rst@test.local',
          password: 'NewPassword456!',
        }),
      (err: any) => err?.statusCode === 401 || err?.statusCode === 403
    );
  });

  it('rejects ?token= query parameter and returns 401 when token is missing', async () => {
    const accessToken = JWT.generateToken(
      { userId: 'u-1', email: 'u@test.local', role: UserRole.PATIENT, tokenType: 'access' },
      process.env.ACCESS_TOKEN_SECRET!,
      '15m'
    );

    const middleware = checkAuth(UserRole.PATIENT);

    let errMissing: any = null;
    await middleware({ headers: {}, cookies: {}, query: {} } as any, {} as any, (e?: any) => {
      errMissing = e;
    });
    assert.equal(errMissing?.statusCode, 401);

    let errQuery: any = null;
    await middleware(
      { headers: {}, cookies: {}, query: { token: accessToken } } as any,
      {} as any,
      (e?: any) => {
        errQuery = e;
      }
    );
    assert.equal(errQuery?.statusCode, 401);
  });

  it('never leaks password, mfaSecret, or mfaBackupCodes in login, profile, or user list', async () => {
    const hashedPassword = await passwordManage.hashingPassword('Secret123!');
    const fullUser = {
      id: 'u-leak-1',
      email: 'leak@test.local',
      password: hashedPassword,
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      needPasswordChange: false,
      isMfaEnabled: false,
      mfaSecret: 'SUPERSECRETBASE32',
      mfaBackupCodes: ['BACKUPHASH1'],
      mfaMethod: null,
    };

    prisma.user.findUnique = (async () => fullUser) as any;
    prisma.user.findUniqueOrThrow = (async () => fullUser) as any;
    (prisma.admin as any).findUnique = async () => ({ id: 'a1', email: 'leak@test.local' });

    const loginRes = await AuthServices.loginIntoDB({
      email: 'leak@test.local',
      password: 'Secret123!',
    });
    assert.equal('password' in (loginRes.user as any), false);
    assert.equal('mfaSecret' in (loginRes.user as any), false);
    assert.equal('mfaBackupCodes' in (loginRes.user as any), false);

    const profileRes = await getMyProfileFromDB({
      userId: fullUser.id,
      email: fullUser.email,
      role: fullUser.role,
    });
    assert.equal('password' in (profileRes as any), false);
    assert.equal('mfaSecret' in (profileRes as any), false);
    assert.equal('mfaBackupCodes' in (profileRes as any), false);

    let capturedSelect: any = null;
    prisma.user.findMany = (async (args: any) => {
      capturedSelect = args?.select;
      return [];
    }) as any;
    prisma.user.count = (async () => 0) as any;
    await UserServices.getAllUsersFromDB({}, {});
    assert.ok(capturedSelect, 'getAllUsersFromDB must specify explicit select');
    assert.ok(!capturedSelect.password);
    assert.ok(!capturedSelect.mfaSecret);
    assert.ok(!capturedSelect.mfaBackupCodes);
  });
});
