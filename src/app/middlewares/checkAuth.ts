import type { NextFunction, Request, Response } from 'express';
import { JWT } from '@/utils/jwtToken';
import { envVars } from '@/config/env';
import { prisma } from '@/config/prisma.config';
import type { JwtPayload } from 'jsonwebtoken';
import AppError from '@/helpers/AppError';
import StatusCode from '@/utils/statusCode';
import { UserStatus } from '@prisma/client';
import { TokenBlacklist } from '@/utils/tokenBlacklist';

const checkAuth =
  (...authRoles: string[]) =>
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      let accessToken = req?.headers?.authorization || req?.cookies?.accessToken;

      // Remove "Bearer " prefix if present
      if (accessToken && accessToken.startsWith('Bearer ')) {
        accessToken = accessToken.slice(7);
      }

      if (!accessToken) {
        throw new AppError(StatusCode.UNAUTHORIZED, 'Token not received');
      }

      if (TokenBlacklist.isRevoked(accessToken)) {
        throw new AppError(StatusCode.UNAUTHORIZED, 'Token has been revoked');
      }

      let tokenVerification: JwtPayload;
      try {
        tokenVerification = JWT.verifyToken(
          accessToken,
          envVars.JWT.ACCESS_TOKEN_SECRET
        ) as JwtPayload;
      } catch {
        throw new AppError(StatusCode.UNAUTHORIZED, 'Invalid or expired access token');
      }

      if (
        !tokenVerification ||
        tokenVerification.tokenType !== 'access' ||
        tokenVerification.mfaRequired ||
        !tokenVerification.userId ||
        !tokenVerification.email
      ) {
        throw new AppError(StatusCode.UNAUTHORIZED, 'Invalid access token');
      }

      // check user exists
      const isUserExist = await prisma.user.findUnique({
        where: {
          email: tokenVerification.email,
        },
      });
      if (!isUserExist) {
        throw new AppError(StatusCode.UNAUTHORIZED, 'User does not exist');
      }

      if (isUserExist.status !== UserStatus.ACTIVE) {
        throw new AppError(StatusCode.FORBIDDEN, 'User account is not active');
      }

      const userRole = tokenVerification.role;
      const hasRoleAccess =
        authRoles.includes(userRole) || (userRole === 'SUPER_ADMIN' && authRoles.includes('ADMIN'));

      if (!hasRoleAccess) {
        throw new AppError(StatusCode.FORBIDDEN, 'Access Denied');
      }

      req.user = tokenVerification;
      next();
    } catch (error) {
      next(error);
    }
  };
export default checkAuth;
