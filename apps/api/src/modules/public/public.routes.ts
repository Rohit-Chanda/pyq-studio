import { Router } from 'express';
import { getPublicQuestionBank, listPublicQuestionBanks } from './public.controller';

export const publicRouter = Router();

publicRouter.get('/question-banks', listPublicQuestionBanks);
publicRouter.get('/question-banks/:id', getPublicQuestionBank);
