import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/errors';

export const createQuestionBankSchema = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(1000).nullable().optional(),
  subjectId: z.string().uuid().nullable().optional(),
  chapterId: z.string().uuid().nullable().optional(),
});

export const updateQuestionBankSchema = createQuestionBankSchema.partial();

export const addQuestionsToBankSchema = z.object({
  questionIds: z.array(z.string().uuid()).min(1).max(200),
  sectionTitle: z.string().trim().max(120).optional(),
});

export const submitPublicationSchema = z.object({
  submissionNotes: z.string().trim().max(1000).optional(),
});

export async function createQuestionBank(req: Request, res: Response, next: NextFunction) {
  try {
    const { title, description, subjectId, chapterId } = req.body;
    const bank = await prisma.questionBank.create({
      data: {
        userId: req.user!.id,
        title,
        description: description ?? null,
        subjectId: subjectId ?? null,
        chapterId: chapterId ?? null,
        isPublic: false,
        status: 'PRIVATE',
      },
      include: {
        subject: { select: { id: true, name: true } },
        chapter: { select: { id: true, name: true } },
        _count: { select: { items: true } },
      },
    });
    return res.status(201).json({ questionBank: bank });
  } catch (err) {
    return next(err);
  }
}

export async function listQuestionBanks(req: Request, res: Response, next: NextFunction) {
  try {
    const isAdmin = req.user!.role === 'ADMIN';
    const scopeAll = isAdmin && req.query.scope === 'all';
    const { subjectId, chapterId, status, search } = req.query as Record<string, string | undefined>;

    const where: Record<string, unknown> = scopeAll ? {} : { userId: req.user!.id };
    if (subjectId) where.subjectId = subjectId;
    if (chapterId) where.chapterId = chapterId;
    if (status) where.status = status;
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
        user: { select: { id: true, name: true } },
        subject: { select: { id: true, name: true } },
        chapter: { select: { id: true, name: true } },
        _count: { select: { items: true } },
        publications: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });

    return res.json({ questionBanks });
  } catch (err) {
    return next(err);
  }
}

export async function getQuestionBank(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const bank = await prisma.questionBank.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, name: true } },
        subject: { select: { id: true, name: true } },
        chapter: { select: { id: true, name: true } },
        publications: { orderBy: { createdAt: 'desc' }, take: 1 },
        exportedPdfs: { orderBy: { createdAt: 'desc' }, take: 10 },
        items: {
          orderBy: { orderIndex: 'asc' },
          include: {
            question: {
              include: {
                options: { orderBy: { orderIndex: 'asc' } },
                answerKey: true,
                subject: { select: { id: true, name: true } },
                chapter: { select: { id: true, name: true } },
                document: { select: { id: true, originalFilename: true } },
              },
            },
          },
        },
      },
    });

    if (!bank) {
      throw new AppError(404, 'Question bank not found');
    }

    const isOwner = req.user && bank.userId === req.user.id;
    const isAdmin = req.user?.role === 'ADMIN';
    const isApprovedPublic = bank.isPublic && bank.status === 'APPROVED';

    if (!isOwner && !isAdmin && !isApprovedPublic) {
      throw new AppError(403, 'You do not have access to this question bank');
    }

    return res.json({ questionBank: bank });
  } catch (err) {
    return next(err);
  }
}

export async function updateQuestionBank(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const existing = await prisma.questionBank.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Question bank not found');
    }
    if (existing.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
      throw new AppError(403, 'You do not have permission to update this question bank');
    }

    const bank = await prisma.questionBank.update({
      where: { id },
      data: req.body,
      include: {
        subject: { select: { id: true, name: true } },
        chapter: { select: { id: true, name: true } },
        _count: { select: { items: true } },
      },
    });

    return res.json({ questionBank: bank });
  } catch (err) {
    return next(err);
  }
}

export async function addQuestionsToBank(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const { questionIds, sectionTitle } = req.body as {
      questionIds: string[];
      sectionTitle?: string;
    };

    const bank = await prisma.questionBank.findUnique({
      where: { id },
      include: {
        items: {
          include: { question: { select: { id: true, contentHash: true } } },
        },
      },
    });

    if (!bank) {
      throw new AppError(404, 'Question bank not found');
    }
    if (bank.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
      throw new AppError(403, 'You do not have permission to modify this question bank');
    }

    const existingQuestionIds = new Set(bank.items.map((i) => i.questionId));
    const existingHashes = new Set(
      bank.items.map((i) => i.question.contentHash).filter((h): h is string => Boolean(h)),
    );

    const candidateQuestions = await prisma.question.findMany({
      where: {
        id: { in: questionIds },
        ...(req.user!.role === 'ADMIN' ? {} : { userId: req.user!.id }),
      },
    });

    let nextOrder = bank.items.reduce((max, i) => Math.max(max, i.orderIndex), -1) + 1;
    let addedCount = 0;
    let skippedDuplicates = 0;

    for (const q of candidateQuestions) {
      if (existingQuestionIds.has(q.id)) {
        skippedDuplicates += 1;
        continue;
      }
      if (q.contentHash && existingHashes.has(q.contentHash)) {
        skippedDuplicates += 1;
        continue;
      }

      await prisma.questionBankItem.create({
        data: {
          questionBankId: id,
          questionId: q.id,
          sectionTitle: sectionTitle ?? null,
          orderIndex: nextOrder++,
        },
      });
      existingQuestionIds.add(q.id);
      if (q.contentHash) existingHashes.add(q.contentHash);
      addedCount += 1;
    }

    return res.status(200).json({ addedCount, skippedDuplicates });
  } catch (err) {
    return next(err);
  }
}

export async function removeQuestionFromBank(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const questionId = String(req.params.questionId);
    const bank = await prisma.questionBank.findUnique({ where: { id } });
    if (!bank) {
      throw new AppError(404, 'Question bank not found');
    }
    if (bank.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
      throw new AppError(403, 'You do not have permission to modify this question bank');
    }

    await prisma.questionBankItem.deleteMany({
      where: { questionBankId: id, questionId },
    });

    return res.json({ message: 'Question removed from bank' });
  } catch (err) {
    return next(err);
  }
}

export async function submitForPublication(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const bank = await prisma.questionBank.findUnique({
      where: { id },
      include: { _count: { select: { items: true } } },
    });

    if (!bank) {
      throw new AppError(404, 'Question bank not found');
    }
    if (bank.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
      throw new AppError(403, 'You do not have permission to submit this question bank');
    }
    if (bank._count.items === 0) {
      throw new AppError(400, 'Add at least one question before submitting for publication');
    }
    if (bank.status === 'PENDING_APPROVAL') {
      throw new AppError(409, 'A publication request is already pending for this bank');
    }

    const [publication] = await prisma.$transaction([
      prisma.publication.create({
        data: {
          questionBankId: id,
          submittedById: req.user!.id,
          status: 'PENDING',
          submissionNotes: req.body?.submissionNotes ?? null,
        },
      }),
      prisma.questionBank.update({
        where: { id },
        data: { status: 'PENDING_APPROVAL', isPublic: false },
      }),
    ]);

    return res.status(201).json({ publication });
  } catch (err) {
    return next(err);
  }
}

export async function deleteQuestionBank(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const bank = await prisma.questionBank.findUnique({ where: { id } });
    if (!bank) {
      throw new AppError(404, 'Question bank not found');
    }
    if (bank.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
      throw new AppError(403, 'You do not have permission to delete this question bank');
    }

    await prisma.questionBank.delete({ where: { id } });
    return res.json({ message: 'Question bank deleted successfully' });
  } catch (err) {
    return next(err);
  }
}
