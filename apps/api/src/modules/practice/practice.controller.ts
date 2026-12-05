import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/errors';

export const startPracticeSchema = z.object({
  questionBankId: z.string().uuid().optional(),
  subjectId: z.string().uuid().optional(),
  chapterId: z.string().uuid().optional(),
  mode: z.enum(['TEST', 'REVIEW']).default('TEST'),
  limit: z.number().int().min(1).max(100).optional(),
  title: z.string().trim().max(160).optional(),
});

export const submitPracticeSchema = z.object({
  responses: z
    .array(
      z.object({
        questionId: z.string().uuid(),
        selectedOptionLabel: z.string().trim().max(20).nullable(),
      }),
    )
    .min(1),
});

export async function startPractice(req: Request, res: Response, next: NextFunction) {
  try {
    const { questionBankId, subjectId, chapterId, mode = 'TEST', limit = 25, title } = req.body as {
      questionBankId?: string;
      subjectId?: string;
      chapterId?: string;
      mode?: 'TEST' | 'REVIEW';
      limit?: number;
      title?: string;
    };

    let selectedQuestions: Array<{
      id: string;
      questionNumber: string | null;
      questionType: string;
      textEn: string | null;
      textHi: string | null;
      examName: string | null;
      examYear: number | null;
      options: Array<{ id: string; label: string; textEn: string | null; textHi: string | null; orderIndex: number }>;
      answerKey: {
        correctOptionLabels: string | null;
        correctAnswerTextEn: string | null;
        explanationEn: string | null;
        explanationHi: string | null;
        isVerified: boolean;
      } | null;
    }> = [];

    let bankTitle = title || 'Practice Session';
    let resolvedSubjectId = subjectId ?? null;
    let resolvedChapterId = chapterId ?? null;
    let isPublicPractice = false;

    if (questionBankId) {
      const bank = await prisma.questionBank.findUnique({
        where: { id: questionBankId },
        include: {
          items: {
            orderBy: { orderIndex: 'asc' },
            include: {
              question: {
                include: {
                  options: { orderBy: { orderIndex: 'asc' } },
                  answerKey: true,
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
      const isPublicApproved = bank.isPublic && bank.status === 'APPROVED';

      if (!isOwner && !isAdmin && !isPublicApproved) {
        throw new AppError(403, 'You do not have access to practice this question bank');
      }

      bankTitle = bank.title;
      resolvedSubjectId = bank.subjectId;
      resolvedChapterId = bank.chapterId;
      isPublicPractice = isPublicApproved;
      selectedQuestions = bank.items.map((item) => item.question).slice(0, limit);
    } else {
      const where: Record<string, unknown> = {};
      if (resolvedSubjectId) where.subjectId = resolvedSubjectId;
      if (resolvedChapterId) where.chapterId = resolvedChapterId;

      if (req.user) {
        where.OR = [
          { userId: req.user.id },
          {
            bankItems: {
              some: {
                questionBank: { isPublic: true, status: 'APPROVED' },
              },
            },
          },
        ];
      } else {
        where.bankItems = {
          some: {
            questionBank: { isPublic: true, status: 'APPROVED' },
          },
        };
        isPublicPractice = true;
      }

      selectedQuestions = await prisma.question.findMany({
        where,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          options: { orderBy: { orderIndex: 'asc' } },
          answerKey: true,
        },
      });
    }

    if (selectedQuestions.length === 0) {
      throw new AppError(400, 'No questions matched the selected practice criteria');
    }

    const creatorId = req.user?.id;
    let practiceTestId: string;

    if (creatorId) {
      const pt = await prisma.practiceTest.create({
        data: {
          createdById: creatorId,
          questionBankId: questionBankId ?? null,
          subjectId: resolvedSubjectId,
          chapterId: resolvedChapterId,
          title: bankTitle,
          totalQuestions: selectedQuestions.length,
          isPublic: isPublicPractice,
        },
      });
      practiceTestId = pt.id;
    } else {
      // Public visitor practicing an approved question bank
      const bankOwner = questionBankId
        ? await prisma.questionBank.findUnique({ where: { id: questionBankId }, select: { userId: true } })
        : null;
      const fallbackOwner =
        bankOwner?.userId ||
        (await prisma.user.findFirst({ select: { id: true } }))?.id;
      if (!fallbackOwner) {
        throw new AppError(500, 'No system user available for public practice tracking');
      }
      const pt = await prisma.practiceTest.create({
        data: {
          createdById: fallbackOwner,
          questionBankId: questionBankId ?? null,
          subjectId: resolvedSubjectId,
          chapterId: resolvedChapterId,
          title: bankTitle,
          totalQuestions: selectedQuestions.length,
          isPublic: true,
        },
      });
      practiceTestId = pt.id;
    }

    const questionIds = selectedQuestions.map((q) => q.id);
    const attempt = await prisma.practiceAttempt.create({
      data: {
        practiceTestId,
        userId: req.user?.id ?? null,
        mode,
        status: 'IN_PROGRESS',
        maxScore: selectedQuestions.length,
        questionOrder: questionIds,
      },
    });

    // Only include answers immediately if the user explicitly selected REVIEW mode
    const sanitizedQuestions = selectedQuestions.map((q) => ({
      id: q.id,
      questionNumber: q.questionNumber,
      questionType: q.questionType,
      textEn: q.textEn,
      textHi: q.textHi,
      examName: q.examName,
      examYear: q.examYear,
      options: q.options,
      ...(mode === 'REVIEW' ? { answerKey: q.answerKey } : {}),
    }));

    return res.status(201).json({
      attempt: {
        id: attempt.id,
        practiceTestId,
        title: bankTitle,
        mode: attempt.mode,
        status: attempt.status,
        totalQuestions: selectedQuestions.length,
      },
      questions: sanitizedQuestions,
    });
  } catch (err) {
    return next(err);
  }
}

export async function submitPractice(req: Request, res: Response, next: NextFunction) {
  try {
    const attemptId = String(req.params.id);
    const attempt = await prisma.practiceAttempt.findUnique({
      where: { id: attemptId },
      include: { practiceTest: true },
    });

    if (!attempt) {
      throw new AppError(404, 'Practice attempt not found');
    }

    if (attempt.userId && (!req.user || (attempt.userId !== req.user.id && req.user.role !== 'ADMIN'))) {
      throw new AppError(403, 'You do not have access to this practice attempt');
    }

    const questionIds = Array.isArray(attempt.questionOrder)
      ? (attempt.questionOrder as string[])
      : [];

    const questions = await prisma.question.findMany({
      where: { id: { in: questionIds } },
      include: {
        options: { orderBy: { orderIndex: 'asc' } },
        answerKey: true,
      },
    });

    const questionMap = new Map(questions.map((q) => [q.id, q]));
    const responseMap = new Map<string, string | null>();
    for (const r of req.body.responses as Array<{ questionId: string; selectedOptionLabel: string | null }>) {
      responseMap.set(r.questionId, r.selectedOptionLabel ? r.selectedOptionLabel.toUpperCase() : null);
    }

    let correctCount = 0;
    let incorrectCount = 0;
    let unansweredCount = 0;

    const breakdown: Array<Record<string, unknown>> = [];

    await prisma.$transaction(async (tx) => {
      await tx.practiceResponse.deleteMany({ where: { attemptId } });

      for (const qId of questionIds) {
        const q = questionMap.get(qId);
        if (!q) continue;

        const selected = responseMap.get(qId) ?? null;
        const correctLabel = q.answerKey?.correctOptionLabels?.toUpperCase().trim() || null;

        let isCorrect: boolean | null = null;
        if (!selected) {
          unansweredCount += 1;
        } else if (correctLabel) {
          isCorrect = correctLabel.split(',').map((s) => s.trim()).includes(selected);
          if (isCorrect) correctCount += 1;
          else incorrectCount += 1;
        } else {
          // Answer key not set for this question yet
          isCorrect = null;
        }

        await tx.practiceResponse.create({
          data: {
            attemptId,
            questionId: qId,
            selectedOptionLabel: selected,
            isCorrect,
          },
        });

        breakdown.push({
          questionId: q.id,
          textEn: q.textEn,
          textHi: q.textHi,
          options: q.options,
          selectedOptionLabel: selected,
          isCorrect,
          correctOptionLabels: correctLabel,
          explanationEn: q.answerKey?.explanationEn || null,
          explanationHi: q.answerKey?.explanationHi || null,
          answerVerified: Boolean(q.answerKey?.isVerified),
        });
      }

      await tx.practiceAttempt.update({
        where: { id: attemptId },
        data: {
          status: 'SUBMITTED',
          score: correctCount,
          maxScore: questionIds.length,
          correctCount,
          incorrectCount,
          unansweredCount,
          submittedAt: new Date(),
        },
      });
    });

    return res.json({
      summary: {
        attemptId,
        score: correctCount,
        maxScore: questionIds.length,
        correctCount,
        incorrectCount,
        unansweredCount,
      },
      breakdown,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getPracticeHistory(req: Request, res: Response, next: NextFunction) {
  try {
    const attempts = await prisma.practiceAttempt.findMany({
      where: { userId: req.user!.id },
      orderBy: { createdAt: 'desc' },
      take: 30,
      include: {
        practiceTest: {
          select: {
            id: true,
            title: true,
            totalQuestions: true,
            subject: { select: { name: true } },
            chapter: { select: { name: true } },
          },
        },
      },
    });
    return res.json({ attempts });
  } catch (err) {
    return next(err);
  }
}
