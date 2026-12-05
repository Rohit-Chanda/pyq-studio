import { Router } from 'express';
import { adminRouter } from '../modules/admin/admin.routes';
import { authRouter } from '../modules/auth/auth.routes';
import { dashboardRouter } from '../modules/dashboard/dashboard.routes';
import { documentsRouter } from '../modules/documents/documents.routes';
import { exportRouter } from '../modules/export/export.routes';
import { practiceRouter } from '../modules/practice/practice.routes';
import { processingRouter } from '../modules/processing/processing.routes';
import { publicRouter } from '../modules/public/public.routes';
import { questionBanksRouter } from '../modules/question-banks/question-banks.routes';
import { questionsRouter } from '../modules/questions/questions.routes';
import { subjectsRouter } from '../modules/subjects/subjects.routes';

export const apiRouter = Router();

apiRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'pyq-studio-api',
    timestamp: new Date().toISOString(),
  });
});

apiRouter.use('/auth', authRouter);
apiRouter.use('/dashboard', dashboardRouter);
apiRouter.use('/documents', documentsRouter);
apiRouter.use('/processing', processingRouter);
apiRouter.use('/questions', questionsRouter);
apiRouter.use('/question-banks', questionBanksRouter);
apiRouter.use('/subjects', subjectsRouter);
apiRouter.use('/export', exportRouter);
apiRouter.use('/practice', practiceRouter);
apiRouter.use('/public', publicRouter);
apiRouter.use('/admin', adminRouter);
