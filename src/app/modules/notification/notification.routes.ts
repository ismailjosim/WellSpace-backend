import { Router } from 'express';
import { UserRole } from '@prisma/client';
import checkAuth from '@/middlewares/checkAuth';
import { NotificationController } from './notification.controller';

const router = Router();

const notificationAccessRoles = [
  UserRole.ADMIN,
  UserRole.SUPER_ADMIN,
  UserRole.DOCTOR,
  UserRole.PATIENT,
  UserRole.SHOP_MANAGER,
  UserRole.SHOP_ASSISTANT,
];

router.get('/', checkAuth(...notificationAccessRoles), NotificationController.getMyNotifications);

router.get(
  '/stream',
  checkAuth(...notificationAccessRoles),
  NotificationController.streamMyNotifications
);

router.get(
  '/:id',
  checkAuth(...notificationAccessRoles),
  NotificationController.getSingleNotification
);

router.patch(
  '/read-all',
  checkAuth(...notificationAccessRoles),
  NotificationController.markAllNotificationsAsRead
);

router.patch(
  '/:id/read',
  checkAuth(...notificationAccessRoles),
  NotificationController.markNotificationAsRead
);

export const NotificationRoutes = router;
