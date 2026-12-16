import { z } from 'zod';

export const updateQuestionSchema = z.object({
  questionNumber: z.string().trim().max(20).nullable().optional(),
  questionType: z.enum(['MCQ_SINGLE', 'MCQ_MULTI', 'NUMERICAL', 'SUBJECTIVE']).optional(),
  questionCategory: z.enum(['PYQ', 'PRACTICE']).optional(),
  sourceSection: z.string().trim().max(120).nullable().optional(),
  textEn: z.string().trim().nullable().optional(),
  textHi: z.string().trim().nullable().optional(),
  examName: z.string().trim().max(120).nullable().optional(),
  examDate: z.string().trim().max(50).nullable().optional(),
  examYear: z.number().int().min(1950).max(2100).nullable().optional(),
  examShift: z.string().trim().max(50).nullable().optional(),
  subjectId: z.string().uuid().nullable().optional(),
  chapterId: z.string().uuid().nullable().optional(),
  needsReview: z.boolean().optional(),
  options: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(10),
        textEn: z.string().trim().nullable().optional(),
        textHi: z.string().trim().nullable().optional(),
        orderIndex: z.number().int().min(0).optional(),
      }),
    )
    .optional(),
  answerKey: z
    .object({
      correctOptionLabels: z.string().trim().max(50).nullable().optional(),
      correctAnswerTextEn: z.string().trim().nullable().optional(),
      correctAnswerTextHi: z.string().trim().nullable().optional(),
      explanationEn: z.string().trim().nullable().optional(),
      explanationHi: z.string().trim().nullable().optional(),
    })
    .optional(),
});

export const verifyQuestionSchema = z.object({
  verificationStatus: z.enum(['VERIFIED', 'UNVERIFIED', 'REJECTED']),
  verifyAnswerKey: z.boolean().optional(),
});

export const bulkQuestionActionSchema = z
  .object({
    questionIds: z.array(z.string().uuid()).min(1).max(250),
    subjectId: z.string().uuid().nullable().optional(),
    chapterId: z.string().uuid().nullable().optional(),
    verificationStatus: z.enum(['VERIFIED', 'UNVERIFIED', 'REJECTED']).optional(),
    onlyUnflagged: z.boolean().optional(),
    autoNumber: z.boolean().optional(),
  })
  .refine(
    (d) =>
      d.subjectId !== undefined ||
      d.chapterId !== undefined ||
      d.verificationStatus !== undefined ||
      d.autoNumber === true,
    { message: 'Provide at least subject, chapter, verificationStatus, or autoNumber to update.' },
  );
