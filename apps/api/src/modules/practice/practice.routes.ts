import { Router } from 'express';
import { optionalAuth, requireAuth } from '../../middleware/auth.middleware';
import { validateBody } from '../../utils/validate';
import {
  getPracticeHistory,
  startPractice,
  startPracticeSchema,
  submitPractice,
  submitPracticeSchema,
} from './practice.controller';

export const practiceRouter = Router();

practiceRouter.post('/start', optionalAuth, validateBody(startPracticeSchema), startPractice);
practiceRouter.post('/:id/submit', optionalAuth, validateBody(submitPracticeSchema), submitPractice);
practiceRouter.get('/history', requireAuth, getPracticeHistory);
