import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { validateBody } from '../../utils/validate';
import {
  approvePublication,
  listPublicationRequests,
  listUsers,
  rejectPublication,
  reviewPublicationSchema,
  updateUser,
  updateUserSchema,
} from './admin.controller';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole('ADMIN'));

adminRouter.get('/users', listUsers);
adminRouter.patch('/users/:id', validateBody(updateUserSchema), updateUser);
adminRouter.get('/publication-requests', listPublicationRequests);
adminRouter.post(
  '/publication-requests/:id/approve',
  validateBody(reviewPublicationSchema),
  approvePublication,
);
adminRouter.post(
  '/publication-requests/:id/reject',
  validateBody(reviewPublicationSchema),
  rejectPublication,
);
