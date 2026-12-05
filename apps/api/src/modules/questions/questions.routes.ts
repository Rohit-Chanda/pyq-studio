import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware';
import { validateBody } from '../../utils/validate';
import {
  deleteQuestion,
  getQuestion,
  listQuestions,
  updateQuestion,
  verifyQuestion,
} from './questions.controller';
import { updateQuestionSchema, verifyQuestionSchema } from './questions.schemas';

export const questionsRouter = Router();

questionsRouter.use(requireAuth);

questionsRouter.get('/', listQuestions);
questionsRouter.get('/:id', getQuestion);
questionsRouter.put('/:id', validateBody(updateQuestionSchema), updateQuestion);
questionsRouter.delete('/:id', deleteQuestion);
questionsRouter.post('/:id/verify', validateBody(verifyQuestionSchema), verifyQuestion);
