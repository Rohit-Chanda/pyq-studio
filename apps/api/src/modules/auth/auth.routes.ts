import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware';
import { validateBody } from '../../utils/validate';
import * as authController from './auth.controller';
import { loginSchema, registerSchema, updateProfileSchema } from './auth.schemas';

export const authRouter = Router();

authRouter.post('/register', validateBody(registerSchema), authController.register);
authRouter.post('/login', validateBody(loginSchema), authController.login);
authRouter.post('/logout', authController.logout);
authRouter.get('/me', requireAuth, authController.me);
authRouter.put('/me', requireAuth, validateBody(updateProfileSchema), authController.updateMe);
