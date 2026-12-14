import { NextFunction, Request, Response } from 'express';
import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/errors';

export async function startExtractionJob(req: Request, res: Response, next: NextFunction) {
  try {
    const documentId = String(req.params.documentId);
    const document = await prisma.document.findUnique({ where: { id: documentId } });

    if (!document) {
      throw new AppError(404, 'Document not found');
    }

    if (document.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
      throw new AppError(403, 'You do not have access to process this document');
    }

    const activeJob = await prisma.processingJob.findFirst({
      where: {
        documentId,
        jobType: 'EXTRACT_PYQ',
        status: { in: ['QUEUED', 'PROCESSING'] },
      },
    });

    if (activeJob) {
      return res.status(200).json({
        job: activeJob,
        message: 'Extraction job is already queued or running',
      });
    }

    const subjectId = typeof req.body?.subjectId === 'string' ? req.body.subjectId : null;
    const chapterId = typeof req.body?.chapterId === 'string' ? req.body.chapterId : null;
    const forceOcr = Boolean(req.body?.forceOcr);
    const languageMode = req.body?.languageMode === 'en+hi' ? 'en+hi' : 'en';
    const extractionMode = ['pyq_only', 'pyq_and_practice', 'all_mcqs'].includes(
      req.body?.extractionMode,
    )
      ? req.body.extractionMode
      : 'all_mcqs';
    const customHeadings =
      typeof req.body?.customHeadings === 'string'
        ? req.body.customHeadings
            .split(',')
            .map((h: string) => h.trim())
            .filter(Boolean)
        : Array.isArray(req.body?.customHeadings)
          ? req.body.customHeadings
          : [];

    const [job] = await prisma.$transaction([
      prisma.processingJob.create({
        data: {
          documentId,
          userId: document.userId,
          jobType: 'EXTRACT_PYQ',
          status: 'QUEUED',
          progressPercent: 0,
          currentStep: 'Queued for Python PDF worker',
          payloadJson: {
            subjectId,
            chapterId,
            forceOcr,
            languageMode,
            extractionMode,
            customHeadings,
          },
        },
      }),
      prisma.document.update({
        where: { id: documentId },
        data: { status: 'QUEUED', errorMessage: null },
      }),
    ]);

    return res.status(201).json({ job });
  } catch (err) {
    return next(err);
  }
}

export async function getJobStatus(req: Request, res: Response, next: NextFunction) {
  try {
    const jobId = String(req.params.jobId);
    const job = await prisma.processingJob.findUnique({
      where: { id: jobId },
      include: {
        document: {
          select: {
            id: true,
            originalFilename: true,
            pageCount: true,
            status: true,
          },
        },
      },
    });

    if (!job) {
      throw new AppError(404, 'Processing job not found');
    }

    if (job.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
      throw new AppError(403, 'You do not have access to this processing job');
    }

    return res.json({ job });
  } catch (err) {
    return next(err);
  }
}

export async function listProcessingJobs(req: Request, res: Response, next: NextFunction) {
  try {
    const isAdmin = req.user!.role === 'ADMIN';
    const scopeAll = isAdmin && req.query.scope === 'all';

    const jobs = await prisma.processingJob.findMany({
      where: scopeAll ? {} : { userId: req.user!.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        document: {
          select: { id: true, originalFilename: true, pageCount: true },
        },
        questionBank: {
          select: { id: true, title: true },
        },
      },
    });

    return res.json({ jobs });
  } catch (err) {
    return next(err);
  }
}
