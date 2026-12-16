import { Router } from 'express';
import { optionalAuth, requireAuth } from '../../middleware/auth.middleware';
import { validateBody } from '../../utils/validate';
import {
  addQuestionsToBank,
  addQuestionsToBankSchema,
  createQuestionBank,
  createQuestionBankSchema,
  deleteQuestionBank,
  getQuestionBank,
  listQuestionBanks,
  removeQuestionFromBank,
  reorderQuestionBank,
  reorderQuestionBankSchema,
  submitForPublication,
  submitPublicationSchema,
  updateQuestionBank,
  updateQuestionBankSchema,
} from './question-banks.controller';

export const questionBanksRouter = Router();

questionBanksRouter.post('/', requireAuth, validateBody(createQuestionBankSchema), createQuestionBank);
questionBanksRouter.get('/', requireAuth, listQuestionBanks);
questionBanksRouter.get('/:id', optionalAuth, getQuestionBank);
questionBanksRouter.put('/:id', requireAuth, validateBody(updateQuestionBankSchema), updateQuestionBank);
questionBanksRouter.delete('/:id', requireAuth, deleteQuestionBank);
questionBanksRouter.post(
  '/:id/questions',
  requireAuth,
  validateBody(addQuestionsToBankSchema),
  addQuestionsToBank,
);
questionBanksRouter.delete('/:id/questions/:questionId', requireAuth, removeQuestionFromBank);
questionBanksRouter.post(
  '/:id/reorder',
  requireAuth,
  validateBody(reorderQuestionBankSchema),
  reorderQuestionBank,
);
questionBanksRouter.post(
  '/:id/submit-publication',
  requireAuth,
  validateBody(submitPublicationSchema),
  submitForPublication,
);
