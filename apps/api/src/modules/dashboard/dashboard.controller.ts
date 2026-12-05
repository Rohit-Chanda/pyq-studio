import { NextFunction, Request, Response } from 'express';
import { prisma } from '../../config/prisma';

export async function getDashboardSummary(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = req.user!.id;
    const isAdmin = req.user!.role === 'ADMIN';
    const userFilter = isAdmin ? {} : { userId };

    const [
      totalDocuments,
      totalQuestions,
      totalQuestionBanks,
      activeJobsCount,
      recentDocuments,
      recentJobs,
      recentGeneratedPdfs,
    ] = await Promise.all([
      prisma.document.count({ where: userFilter }),
      prisma.question.count({ where: userFilter }),
      prisma.questionBank.count({ where: userFilter }),
      prisma.processingJob.count({
        where: {
          ...userFilter,
          status: { in: ['QUEUED', 'PROCESSING'] },
        },
      }),
      prisma.document.findMany({
        where: userFilter,
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          originalFilename: true,
          fileSizeBytes: true,
          pageCount: true,
          status: true,
          createdAt: true,
        },
      }),
      prisma.processingJob.findMany({
        where: userFilter,
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: {
          document: {
            select: { originalFilename: true },
          },
        },
      }),
      prisma.exportedPdf.findMany({
        where: userFilter,
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: {
          questionBank: {
            select: { id: true, title: true },
          },
        },
      }),
    ]);

    return res.json({
      stats: {
        totalDocuments,
        totalQuestions,
        totalQuestionBanks,
        activeJobsCount,
      },
      recentDocuments,
      recentJobs,
      recentGeneratedPdfs,
    });
  } catch (err) {
    return next(err);
  }
}
