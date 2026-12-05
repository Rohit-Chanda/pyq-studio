import { NextFunction, Request, Response } from 'express';
import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/errors';

export async function listPublicQuestionBanks(req: Request, res: Response, next: NextFunction) {
  try {
    const { subjectId, chapterId, search } = req.query as Record<string, string | undefined>;
    const where: Record<string, unknown> = {
      isPublic: true,
      status: 'APPROVED',
    };
    if (subjectId) where.subjectId = subjectId;
    if (chapterId) where.chapterId = chapterId;
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    const questionBanks = await prisma.questionBank.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      include: {
        user: { select: { name: true } },
        subject: { select: { id: true, name: true } },
        chapter: { select: { id: true, name: true } },
        _count: { select: { items: true } },
        exportedPdfs: {
          where: { isPublic: true },
          orderBy: { createdAt: 'desc' },
          take: 4,
          select: { id: true, exportType: true, title: true, fileSizeBytes: true, createdAt: true },
        },
      },
    });

    return res.json({ questionBanks });
  } catch (err) {
    return next(err);
  }
}

export async function getPublicQuestionBank(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const bank = await prisma.questionBank.findFirst({
      where: { id, isPublic: true, status: 'APPROVED' },
      include: {
        user: { select: { name: true } },
        subject: { select: { id: true, name: true } },
        chapter: { select: { id: true, name: true } },
        exportedPdfs: {
          where: { isPublic: true },
          orderBy: { createdAt: 'desc' },
        },
        items: {
          orderBy: { orderIndex: 'asc' },
          include: {
            question: {
              select: {
                id: true,
                questionNumber: true,
                questionType: true,
                textEn: true,
                textHi: true,
                examName: true,
                examYear: true,
                examShift: true,
                verificationStatus: true,
                options: { orderBy: { orderIndex: 'asc' } },
                answerKey: {
                  select: {
                    correctOptionLabels: true,
                    correctAnswerTextEn: true,
                    explanationEn: true,
                    explanationHi: true,
                    isVerified: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!bank) {
      throw new AppError(404, 'Public question bank not found');
    }

    return res.json({ questionBank: bank });
  } catch (err) {
    return next(err);
  }
}
