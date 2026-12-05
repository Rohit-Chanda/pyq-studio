import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { validateBody } from '../../utils/validate';
import {
  createChapter,
  createChapterSchema,
  createSubject,
  createSubjectSchema,
  listSubjects,
} from './subjects.controller';

export const subjectsRouter = Router();

subjectsRouter.get('/', listSubjects);
subjectsRouter.post('/', requireAuth, requireRole('ADMIN'), validateBody(createSubjectSchema), createSubject);
subjectsRouter.post('/chapters', requireAuth, requireRole('ADMIN'), validateBody(createChapterSchema), createChapter);
