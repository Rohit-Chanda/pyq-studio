import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware';
import { getJobStatus, listProcessingJobs, startExtractionJob } from './processing.controller';

export const processingRouter = Router();

processingRouter.use(requireAuth);

processingRouter.get('/jobs', listProcessingJobs);
processingRouter.post('/:documentId/start', startExtractionJob);
processingRouter.get('/:jobId/status', getJobStatus);
