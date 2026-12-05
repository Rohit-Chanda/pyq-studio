import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware';
import { getDashboardSummary } from './dashboard.controller';

export const dashboardRouter = Router();

dashboardRouter.get('/summary', requireAuth, getDashboardSummary);
