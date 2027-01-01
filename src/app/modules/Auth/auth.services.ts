import { UserStatus, type User } from '@prisma/client';
import { prisma } from '@/config/prisma.config';
import { passwordManage } from '@/utils/passwordManage';
import { JWT } from '@/utils/jwtToken';
import { envVars } from '@/config/env';
import { TokenBlacklist } from '@/utils/tokenBlacklist';
import AppError from '../../helpers/AppError';
import StatusCode from '../../utils/statusCode';
import { AuthMfaServices } from './auth.mfa.services';
import { AuthPasswordServices } from './auth.password.services';

const loginIntoDB = async (payload: Partial<User>) => {
  const user = await prisma.user.findUnique({
    where: {
      email: payload.email,
    },
  });

  if (!user || user.status !== UserStatus.ACTIVE) {
    throw new AppError(StatusCode.UNAUTHORIZED, 'Invalid email or password.');
  }

  const isCorrectPass = await passwordManage.checkingPassword(
    payload?.password as string,
    user.password
  );

  if (!isCorrectPass) {
    throw new AppError(StatusCode.UNAUTHORIZED, 'Invalid email or password.');
  }

  if (user.isMfaEnabled) {
    const mfaToken = JWT.generateToken(
      {
        userId: user.id,
        email: user.email,
        role: user.role,
        mfaRequired: true,
        tokenType: 'mfa',
      },
      envVars.JWT.MFA_TOKEN_SECRET,
      '5m'
    );

    return {
      mfaRequired: true,
      mfaToken,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
      },
    };
  }

  const basePayload = {
    userId: user.id,
    email: user.email,
    role: user.role,
  };

  const accessToken = JWT.generateToken(
    { ...basePayload, tokenType: 'access' },
    envVars.JWT.ACCESS_TOKEN_SECRET,
    envVars.JWT.ACCESS_TOKEN_EXPIRES
  );

  const refreshToken = JWT.generateToken(
    { ...basePayload, tokenType: 'refresh' },
    envVars.JWT.REFRESH_TOKEN_SECRET,
    envVars.JWT.REFRESH_TOKEN_EXPIRES
  );

  const {
    password: _password,
    mfaSecret: _mfaSecret,
    mfaBackupCodes: _mfaBackupCodes,
    ...userWithoutPassword
  } = user;

  return {
    accessToken,
    refreshToken,
    user: userWithoutPassword,
  };
};

const refreshTokenFromDB = async (token: string) => {
  if (TokenBlacklist.isRevoked(token)) {
    throw new AppError(StatusCode.UNAUTHORIZED, 'Refresh token has been revoked');
  }

  let decodedData;
  try {
    decodedData = JWT.verifyToken(token, envVars.JWT.REFRESH_TOKEN_SECRET);
  } catch {
    throw new AppError(StatusCode.UNAUTHORIZED, 'You are not authorized');
  }

  if (!decodedData || decodedData.tokenType !== 'refresh' || !decodedData.email) {
    throw new AppError(StatusCode.UNAUTHORIZED, 'Invalid refresh token');
  }

  // Revoke the old refresh token (token rotation)
  TokenBlacklist.revoke(token, 30 * 24 * 60 * 60 * 1000);

  const userData = await prisma.user.findUniqueOrThrow({
    where: {
      email: decodedData.email,
      status: UserStatus.ACTIVE,
    },
  });

  const basePayload = {
    userId: userData.id,
    email: userData.email,
    role: userData.role,
  };

  const accessToken = JWT.generateToken(
    { ...basePayload, tokenType: 'access' },
    envVars.JWT.ACCESS_TOKEN_SECRET,
    envVars.JWT.ACCESS_TOKEN_EXPIRES
  );
  const refreshToken = JWT.generateToken(
    { ...basePayload, tokenType: 'refresh' },
    envVars.JWT.REFRESH_TOKEN_SECRET,
    envVars.JWT.REFRESH_TOKEN_EXPIRES
  );

  return {
    accessToken,
    refreshToken,
    needPasswordChange: userData.needPasswordChange,
  };
};

const getMeFromDB = async (userSession: any) => {
  if (!userSession || typeof userSession !== 'string') {
    throw new AppError(StatusCode.UNAUTHORIZED, 'Authentication token not provided');
  }
  if (TokenBlacklist.isRevoked(userSession)) {
    throw new AppError(StatusCode.UNAUTHORIZED, 'Token has been revoked');
  }
  let decodedData;
  try {
    decodedData = JWT.verifyToken(userSession, envVars.JWT.ACCESS_TOKEN_SECRET);
  } catch {
    throw new AppError(StatusCode.UNAUTHORIZED, 'Invalid or expired access token');
  }
  if (
    !decodedData ||
    decodedData.tokenType !== 'access' ||
    decodedData.mfaRequired ||
    !decodedData.email
  ) {
    throw new AppError(StatusCode.UNAUTHORIZED, 'Invalid access token');
  }
  const userData = await prisma.user.findUniqueOrThrow({
    where: {
      email: decodedData.email,
      status: UserStatus.ACTIVE,
    },
    select: {
      id: true,
      email: true,
      role: true,
      needPasswordChange: true,
      status: true,
      isMfaEnabled: true,
      mfaMethod: true,
      createdAt: true,
      updatedAt: true,
      admin: {
        select: {
          id: true,
          name: true,
          email: true,
          profilePhoto: true,
          contactNumber: true,
          isDeleted: true,
          createdAt: true,
          updatedAt: true,
        },
      },
      doctor: {
        select: {
          id: true,
          name: true,
          email: true,
          profilePhoto: true,
          contactNumber: true,
          address: true,
          registrationNumber: true,
          experience: true,
          gender: true,
          appointmentFee: true,
          qualification: true,
          currentWorkingPlace: true,
          designation: true,
          averageRating: true,
          isDeleted: true,
          createdAt: true,
          updatedAt: true,
          doctorSpecialties: {
            include: {
              specialties: true,
            },
          },
        },
      },
      patient: {
        select: {
          id: true,
          name: true,
          email: true,
          profilePhoto: true,
          contactNumber: true,
          address: true,
          isDeleted: true,
          createdAt: true,
          updatedAt: true,
          patientHealthData: true,
        },
      },
      shopStaff: {
        select: {
          id: true,
          name: true,
          email: true,
          contactNumber: true,
          createdAt: true,
          updatedAt: true,
        },
      },
    },
  });
  return userData;
};

export const AuthServices = {
  loginIntoDB,
  refreshTokenFromDB,
  ...AuthPasswordServices,
  getMeFromDB,
  ...AuthMfaServices,
};
