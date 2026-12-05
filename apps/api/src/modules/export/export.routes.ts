import { Router } from 'express';
import { optionalAuth, requireAuth } from '../../middleware/auth.middleware';
import { validateBody } from '../../utils/validate';
import {
  downloadExportedPdf,
  exportAnswerKey,
  exportPdfSchema,
  exportQuestionPaper,
} from './export.controller';

export const exportRouter = Router();

exportRouter.post('/question-paper', requireAuth, validateBody(exportPdfSchema), exportQuestionPaper);
exportRouter.post('/answer-key', requireAuth, validateBody(exportPdfSchema), exportAnswerKey);
exportRouter.get('/:id/download', optionalAuth, downloadExportedPdf);
