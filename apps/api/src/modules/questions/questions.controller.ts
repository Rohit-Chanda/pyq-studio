import { Prisma } from '@prisma/client';
import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/errors';

function computeQuestionHash(
  textEn: string | null | undefined,
  textHi: string | null | undefined,
  options: Array<{ label: string; textEn?: string | null; textHi?: string | null }>,
): string {
  const normalized = [
    (textEn || '').toLowerCase().trim(),
    (textHi || '').toLowerCase().trim(),
    ...options.map(
      (o) => `${o.label}:${(o.textEn || '').toLowerCase().trim()}:${(o.textHi || '').toLowerCase().trim()}`,
    ),
  ]
    .join('|')
    .replace(/\s+/g, ' ');
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export async function listQuestions(req: Request, res: Response, next: NextFunction) {
  try {
    const isAdmin = req.user!.role === 'ADMIN';
    const scopeAll = isAdmin && req.query.scope === 'all';

    const {
      documentId,
      subjectId,
      chapterId,
      examName,
      examYear,
      verificationStatus,
      questionCategory,
      needsReview,
      search,
      sortBy,
      limit = '50',
      offset = '0',
    } = req.query as Record<string, string | undefined>;

    const where: Prisma.QuestionWhereInput = scopeAll ? {} : { userId: req.user!.id };

    if (documentId) where.documentId = documentId;
    if (subjectId) where.subjectId = subjectId;
    if (chapterId) where.chapterId = chapterId;
    if (examName) where.examName = { contains: examName, mode: 'insensitive' };
    if (examYear && !Number.isNaN(Number(examYear))) where.examYear = Number(examYear);
    if (verificationStatus && ['UNVERIFIED', 'VERIFIED', 'REJECTED'].includes(verificationStatus)) {
      where.verificationStatus = verificationStatus as 'UNVERIFIED' | 'VERIFIED' | 'REJECTED';
    }
    if (questionCategory && ['PYQ', 'PRACTICE'].includes(questionCategory)) {
      where.questionCategory = questionCategory as 'PYQ' | 'PRACTICE';
    }
    if (needsReview === 'true') where.needsReview = true;
    if (needsReview === 'false') where.needsReview = false;
    if (search) {
      where.OR = [
        { textEn: { contains: search, mode: 'insensitive' } },
        { textHi: { contains: search, mode: 'insensitive' } },
        { examName: { contains: search, mode: 'insensitive' } },
      ];
    }

    const orderBy: Prisma.QuestionOrderByWithRelationInput[] =
      sortBy === 'examDate'
        ? [{ examYear: 'desc' }, { examDate: 'desc' }, { createdAt: 'desc' }]
        : sortBy === 'sourcePage'
          ? [
              { document: { createdAt: 'desc' } },
              { documentId: 'asc' },
              { sourcePageNumber: 'asc' },
              { createdAt: 'asc' },
            ]
          : [{ createdAt: 'desc' }];

    const take = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const skip = Math.max(Number(offset) || 0, 0);

    const [questions, total] = await Promise.all([
      prisma.question.findMany({
        where,
        orderBy,
        take,
        skip,
        include: {
          options: { orderBy: { orderIndex: 'asc' } },
          answerKey: true,
          subject: { select: { id: true, name: true } },
          chapter: { select: { id: true, name: true } },
          document: { select: { id: true, originalFilename: true } },
        },
      }),
      prisma.question.count({ where }),
    ]);

    const parseQNum = (val: string | null | undefined): number => {
      if (!val) return Number.MAX_SAFE_INTEGER;
      const m = String(val).match(/\d+/);
      return m ? Number(m[0]) : Number.MAX_SAFE_INTEGER;
    };

    if (sortBy === 'sourcePage' && questions.length > 1) {
      questions.sort((a, b) => {
        if ((a.documentId || '') !== (b.documentId || '')) {
          return 0; // preserve document grouping order from Prisma
        }
        const pageDiff = (a.sourcePageNumber ?? Number.MAX_SAFE_INTEGER) - (b.sourcePageNumber ?? Number.MAX_SAFE_INTEGER);
        if (pageDiff !== 0) return pageDiff;
        const numDiff = parseQNum(a.questionNumber) - parseQNum(b.questionNumber);
        if (numDiff !== 0) return numDiff;
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      });
    }

    return res.json({ questions, total, limit: take, offset: skip });
  } catch (err) {
    return next(err);
  }
}

export async function getQuestion(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const question = await prisma.question.findUnique({
      where: { id },
      include: {
        options: { orderBy: { orderIndex: 'asc' } },
        answerKey: true,
        subject: { select: { id: true, name: true } },
        chapter: { select: { id: true, name: true } },
        document: { select: { id: true, originalFilename: true, pageCount: true } },
      },
    });

    if (!question) {
      throw new AppError(404, 'Question not found');
    }

    if (question.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
      throw new AppError(403, 'You do not have access to this question');
    }

    return res.json({ question });
  } catch (err) {
    return next(err);
  }
}

export async function updateQuestion(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const existing = await prisma.question.findUnique({
      where: { id },
      include: { options: true },
    });

    if (!existing) {
      throw new AppError(404, 'Question not found');
    }

    if (existing.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
      throw new AppError(403, 'You do not have permission to edit this question');
    }

    const body = req.body;
    const nextOptions = body.options ?? existing.options;
    const nextTextEn = body.textEn !== undefined ? body.textEn : existing.textEn;
    const nextTextHi = body.textHi !== undefined ? body.textHi : existing.textHi;
    const contentHash = computeQuestionHash(nextTextEn, nextTextHi, nextOptions);

    const updated = await prisma.$transaction(async (tx) => {
      await tx.question.update({
        where: { id },
        data: {
          questionNumber: body.questionNumber !== undefined ? body.questionNumber : existing.questionNumber,
          questionType: body.questionType ?? existing.questionType,
          questionCategory: body.questionCategory ?? existing.questionCategory,
          sourceSection: body.sourceSection !== undefined ? body.sourceSection : existing.sourceSection,
          textEn: nextTextEn,
          textHi: nextTextHi,
          examName: body.examName !== undefined ? body.examName : existing.examName,
          examDate: body.examDate !== undefined ? body.examDate : existing.examDate,
          examYear: body.examYear !== undefined ? body.examYear : existing.examYear,
          examShift: body.examShift !== undefined ? body.examShift : existing.examShift,
          subjectId: body.subjectId !== undefined ? body.subjectId : existing.subjectId,
          chapterId: body.chapterId !== undefined ? body.chapterId : existing.chapterId,
          needsReview: body.needsReview !== undefined ? body.needsReview : existing.needsReview,
          contentHash,
        },
      });

      if (Array.isArray(body.options)) {
        await tx.questionOption.deleteMany({ where: { questionId: id } });
        if (body.options.length > 0) {
          await tx.questionOption.createMany({
            data: body.options.map((opt: { label: string; textEn?: string | null; textHi?: string | null; orderIndex?: number }, idx: number) => ({
              questionId: id,
              label: opt.label.toUpperCase(),
              textEn: opt.textEn ?? null,
              textHi: opt.textHi ?? null,
              orderIndex: opt.orderIndex ?? idx,
            })),
          });
        }
      }

      if (body.answerKey) {
        await tx.answerKey.upsert({
          where: { questionId: id },
          update: {
            correctOptionLabels: body.answerKey.correctOptionLabels ?? null,
            correctAnswerTextEn: body.answerKey.correctAnswerTextEn ?? null,
            correctAnswerTextHi: body.answerKey.correctAnswerTextHi ?? null,
            explanationEn: body.answerKey.explanationEn ?? null,
            explanationHi: body.answerKey.explanationHi ?? null,
          },
          create: {
            questionId: id,
            correctOptionLabels: body.answerKey.correctOptionLabels ?? null,
            correctAnswerTextEn: body.answerKey.correctAnswerTextEn ?? null,
            correctAnswerTextHi: body.answerKey.correctAnswerTextHi ?? null,
            explanationEn: body.answerKey.explanationEn ?? null,
            explanationHi: body.answerKey.explanationHi ?? null,
            isVerified: false,
          },
        });
      }

      return tx.question.findUnique({
        where: { id },
        include: {
          options: { orderBy: { orderIndex: 'asc' } },
          answerKey: true,
          subject: { select: { id: true, name: true } },
          chapter: { select: { id: true, name: true } },
          document: { select: { id: true, originalFilename: true } },
        },
      });
    });

    return res.json({ question: updated });
  } catch (err) {
    return next(err);
  }
}

export async function verifyQuestion(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const { verificationStatus, verifyAnswerKey } = req.body;

    const existing = await prisma.question.findUnique({
      where: { id },
      include: { answerKey: true },
    });

    if (!existing) {
      throw new AppError(404, 'Question not found');
    }

    if (existing.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
      throw new AppError(403, 'You do not have permission to verify this question');
    }

    if (
      verificationStatus === 'VERIFIED' &&
      verifyAnswerKey &&
      !existing.answerKey?.correctOptionLabels &&
      !existing.answerKey?.correctAnswerTextEn &&
      !existing.answerKey?.correctAnswerTextHi
    ) {
      throw new AppError(400, 'Cannot verify answer key without setting a correct answer first');
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.question.update({
        where: { id },
        data: {
          verificationStatus,
          needsReview: verificationStatus === 'VERIFIED' ? false : existing.needsReview,
        },
      });

      if (existing.answerKey) {
        const shouldVerifyAk =
          verificationStatus === 'VERIFIED' &&
          (verifyAnswerKey !== false) &&
          Boolean(
            existing.answerKey.correctOptionLabels ||
              existing.answerKey.correctAnswerTextEn ||
              existing.answerKey.correctAnswerTextHi,
          );

        await tx.answerKey.update({
          where: { questionId: id },
          data: {
            isVerified: verificationStatus === 'VERIFIED' ? shouldVerifyAk : false,
            verifiedById: shouldVerifyAk ? req.user!.id : null,
            verifiedAt: shouldVerifyAk ? new Date() : null,
          },
        });
      }

      return tx.question.findUnique({
        where: { id },
        include: {
          options: { orderBy: { orderIndex: 'asc' } },
          answerKey: true,
          subject: { select: { id: true, name: true } },
          chapter: { select: { id: true, name: true } },
        },
      });
    });

    return res.json({ question: updated });
  } catch (err) {
    return next(err);
  }
}

export async function deleteQuestion(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const existing = await prisma.question.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Question not found');
    }
    if (existing.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
      throw new AppError(403, 'You do not have permission to delete this question');
    }

    await prisma.question.delete({ where: { id } });
    return res.json({ message: 'Question deleted successfully' });
  } catch (err) {
    return next(err);
  }
}

export async function bulkUpdateQuestions(req: Request, res: Response, next: NextFunction) {
  try {
    const {
      questionIds,
      subjectId,
      chapterId,
      verificationStatus,
      onlyUnflagged = false,
      autoNumber = false,
    } = req.body as {
      questionIds: string[];
      subjectId?: string | null;
      chapterId?: string | null;
      verificationStatus?: 'VERIFIED' | 'UNVERIFIED' | 'REJECTED';
      onlyUnflagged?: boolean;
      autoNumber?: boolean;
    };

    const isAdmin = req.user!.role === 'ADMIN';
    const matching = await prisma.question.findMany({
      where: {
        id: { in: questionIds },
        ...(isAdmin ? {} : { userId: req.user!.id }),
        ...(onlyUnflagged ? { needsReview: false } : {}),
      },
      select: { id: true },
    });

    const allowedSet = new Set(matching.map((q) => q.id));
    const orderedTargetIds = questionIds.filter((id) => allowedSet.has(id));
    if (orderedTargetIds.length === 0) {
      return res.json({ updatedCount: 0, updatedIds: [] });
    }

    const updateData: Record<string, unknown> = {};
    if (subjectId !== undefined) updateData.subjectId = subjectId;
    if (chapterId !== undefined) updateData.chapterId = chapterId;
    if (verificationStatus !== undefined) {
      updateData.verificationStatus = verificationStatus;
      if (verificationStatus === 'VERIFIED') {
        updateData.needsReview = false;
      }
    }

    let updatedCount = 0;
    if (Object.keys(updateData).length > 0) {
      const result = await prisma.question.updateMany({
        where: { id: { in: orderedTargetIds } },
        data: updateData,
      });
      updatedCount = result.count;
    }

    if (autoNumber) {
      await prisma.$transaction(
        orderedTargetIds.map((qId, idx) =>
          prisma.question.update({
            where: { id: qId },
            data: { questionNumber: String(idx + 1) },
          }),
        ),
      );
      updatedCount = orderedTargetIds.length;
    }

    return res.json({
      updatedCount,
      updatedIds: orderedTargetIds,
    });
  } catch (err) {
    return next(err);
  }
}
