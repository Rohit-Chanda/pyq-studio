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

export const reorderQuestionBankSchema = z.object({
  mode: z.enum(['source', 'custom']).default('source'),
  orderedItemIds: z.array(z.string().uuid()).optional(),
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

    // Preserve exact client-provided questionIds order instead of SQL IN (...) heap order
    const byId = new Map(candidateQuestions.map((q) => [q.id, q]));

    for (const qId of questionIds) {
      const q = byId.get(qId);
      if (!q) continue;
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

function parseNumericQNumber(val: string | null | undefined): number {
  if (!val) return Number.MAX_SAFE_INTEGER;
  const m = String(val).match(/\d+/);
  return m ? Number(m[0]) : Number.MAX_SAFE_INTEGER;
}

export async function reorderQuestionBank(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const { mode = 'source', orderedItemIds } = req.body as {
      mode?: 'source' | 'custom';
      orderedItemIds?: string[];
    };

    const bank = await prisma.questionBank.findUnique({
      where: { id },
      include: {
        items: {
          orderBy: { orderIndex: 'asc' },
          include: {
            question: {
              select: {
                id: true,
                documentId: true,
                sourcePageNumber: true,
                questionNumber: true,
                createdAt: true,
                document: { select: { createdAt: true } },
              },
            },
          },
        },
      },
    });

    if (!bank) {
      throw new AppError(404, 'Question bank not found');
    }
    if (bank.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
      throw new AppError(403, 'You do not have permission to reorder this question bank');
    }

    let sortedItems = [...bank.items];
    if (mode === 'custom' && orderedItemIds && orderedItemIds.length > 0) {
      const rankMap = new Map(orderedItemIds.map((itemId, idx) => [itemId, idx]));
      sortedItems.sort((a, b) => {
        const ra = rankMap.get(a.id) ?? Number.MAX_SAFE_INTEGER;
        const rb = rankMap.get(b.id) ?? Number.MAX_SAFE_INTEGER;
        if (ra !== rb) return ra - rb;
        return a.orderIndex - b.orderIndex;
      });
    } else {
      sortedItems.sort((a, b) => {
        const docTimeA = a.question.document?.createdAt
          ? new Date(a.question.document.createdAt).getTime()
          : 0;
        const docTimeB = b.question.document?.createdAt
          ? new Date(b.question.document.createdAt).getTime()
          : 0;
        if (docTimeA !== docTimeB) return docTimeA - docTimeB;

        const docIdA = a.question.documentId || '';
        const docIdB = b.question.documentId || '';
        if (docIdA !== docIdB) return docIdA.localeCompare(docIdB);

        const pageA = a.question.sourcePageNumber ?? Number.MAX_SAFE_INTEGER;
        const pageB = b.question.sourcePageNumber ?? Number.MAX_SAFE_INTEGER;
        if (pageA !== pageB) return pageA - pageB;

        const numA = parseNumericQNumber(a.question.questionNumber);
        const numB = parseNumericQNumber(b.question.questionNumber);
        if (numA !== numB) return numA - numB;

        return (
          new Date(a.question.createdAt).getTime() - new Date(b.question.createdAt).getTime()
        );
      });
    }

    await prisma.$transaction(
      sortedItems.map((item, idx) =>
        prisma.questionBankItem.update({
          where: { id: item.id },
          data: { orderIndex: idx },
        }),
      ),
    );

    return res.json({ reorderedCount: sortedItems.length });
  } catch (err) {
    return next(err);
  }
}
