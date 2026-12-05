import { execFile } from 'child_process';
import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/errors';
import { sanitizeFilename, storageProvider } from '../../utils/storage';

const execFileAsync = promisify(execFile);

export const exportPdfSchema = z.object({
  questionBankId: z.string().uuid(),
  title: z.string().trim().max(180).optional(),
  includeUnverified: z.boolean().optional(),
});

function resolveWorkerPython(): { pythonExe: string; workerDir: string } {
  const workerDir = path.resolve(__dirname, '../../../../../services/pdf-worker');
  const venvWin = path.join(workerDir, '.venv', 'Scripts', 'python.exe');
  const venvUnix = path.join(workerDir, '.venv', 'bin', 'python');
  const pythonExe = fs.existsSync(venvWin)
    ? venvWin
    : fs.existsSync(venvUnix)
      ? venvUnix
      : 'python';
  return { pythonExe, workerDir };
}

async function runPdfExport(
  req: Request,
  exportType: 'QUESTION_PAPER' | 'ANSWER_KEY',
) {
  const { questionBankId, title, includeUnverified = true } = req.body as {
    questionBankId: string;
    title?: string;
    includeUnverified?: boolean;
  };

  const bank = await prisma.questionBank.findUnique({
    where: { id: questionBankId },
    include: {
      subject: { select: { name: true } },
      chapter: { select: { name: true } },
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

  const isOwner = bank.userId === req.user!.id;
  const isAdmin = req.user!.role === 'ADMIN';
  const isPublicApproved = bank.isPublic && bank.status === 'APPROVED';

  if (!isOwner && !isAdmin && !isPublicApproved) {
    throw new AppError(403, 'You do not have permission to export this question bank');
  }

  if (bank.items.length === 0) {
    throw new AppError(400, 'Question bank contains no questions to export');
  }

  const docTitle = title || bank.title;
  const suffix = exportType === 'ANSWER_KEY' ? 'answer-key' : 'question-paper';
  const safeBase = sanitizeFilename(`${docTitle}-${suffix}`).replace(/\.pdf$/i, '');
  const uniqueId = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const pdfFilename = `${uniqueId}-${safeBase}.pdf`;
  const storageKey = `generated/${pdfFilename}`;
  const pdfOutputPath = storageProvider.resolveLocalPath(storageKey);
  const tmpJsonPath = storageProvider.resolveLocalPath(`generated/tmp-${uniqueId}.json`);

  const payload = {
    include_unverified: includeUnverified,
    bank: {
      title: docTitle,
      description: bank.description,
      subject_name: bank.subject?.name || null,
      chapter_name: bank.chapter?.name || null,
    },
    questions: bank.items.map((item) => ({
      section_title: item.sectionTitle,
      question_number: item.question.questionNumber,
      text_en: item.question.textEn,
      text_hi: item.question.textHi,
      exam_name: item.question.examName,
      exam_year: item.question.examYear,
      exam_date: item.question.examDate,
      exam_shift: item.question.examShift,
      verification_status: item.question.verificationStatus,
      options: item.question.options.map((o) => ({
        label: o.label,
        text_en: o.textEn,
        text_hi: o.textHi,
      })),
      // Never pass answerKey into QUESTION_PAPER payload
      ...(exportType === 'ANSWER_KEY'
        ? {
            answer_key: item.question.answerKey
              ? {
                  correct_option_labels: item.question.answerKey.correctOptionLabels,
                  correct_answer_text_en: item.question.answerKey.correctAnswerTextEn,
                  correct_answer_text_hi: item.question.answerKey.correctAnswerTextHi,
                  explanation_en: item.question.answerKey.explanationEn,
                  explanation_hi: item.question.answerKey.explanationHi,
                  is_verified: item.question.answerKey.isVerified,
                }
              : null,
          }
        : {}),
    })),
  };

  await fs.promises.writeFile(tmpJsonPath, JSON.stringify(payload, null, 2), 'utf-8');

  try {
    const { pythonExe, workerDir } = resolveWorkerPython();
    await execFileAsync(
      pythonExe,
      [
        '-m',
        'app.generators.cli',
        '--type',
        exportType === 'ANSWER_KEY' ? 'key' : 'paper',
        '--input',
        tmpJsonPath,
        '--output',
        pdfOutputPath,
      ],
      { cwd: workerDir, timeout: 60_000 },
    );
  } catch (err) {
    throw new AppError(
      500,
      'Failed to generate PDF via Python ReportLab engine. Ensure Python dependencies are installed.',
      err instanceof Error ? err.message : String(err),
    );
  } finally {
    if (fs.existsSync(tmpJsonPath)) {
      await fs.promises.unlink(tmpJsonPath).catch(() => undefined);
    }
  }

  const stat = await fs.promises.stat(pdfOutputPath);
  const exportedPdf = await prisma.exportedPdf.create({
    data: {
      userId: req.user!.id,
      questionBankId: bank.id,
      exportType,
      title: `${docTitle} (${exportType === 'ANSWER_KEY' ? 'Answer Key' : 'Question Paper'})`,
      storageKey,
      fileSizeBytes: stat.size,
      isPublic: isPublicApproved,
    },
  });

  return exportedPdf;
}

export async function exportQuestionPaper(req: Request, res: Response, next: NextFunction) {
  try {
    const exportedPdf = await runPdfExport(req, 'QUESTION_PAPER');
    return res.status(201).json({
      exportedPdf,
      downloadUrl: `/api/export/${exportedPdf.id}/download`,
    });
  } catch (err) {
    return next(err);
  }
}

export async function exportAnswerKey(req: Request, res: Response, next: NextFunction) {
  try {
    const exportedPdf = await runPdfExport(req, 'ANSWER_KEY');
    return res.status(201).json({
      exportedPdf,
      downloadUrl: `/api/export/${exportedPdf.id}/download`,
    });
  } catch (err) {
    return next(err);
  }
}

export async function downloadExportedPdf(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const exported = await prisma.exportedPdf.findUnique({
      where: { id },
      include: { questionBank: { select: { isPublic: true, status: true, userId: true } } },
    });

    if (!exported) {
      throw new AppError(404, 'Exported PDF not found');
    }

    const isOwner = req.user && (exported.userId === req.user.id || exported.questionBank.userId === req.user.id);
    const isAdmin = req.user?.role === 'ADMIN';
    const isPublic =
      exported.isPublic || (exported.questionBank.isPublic && exported.questionBank.status === 'APPROVED');

    if (!isOwner && !isAdmin && !isPublic) {
      throw new AppError(403, 'You do not have access to download this PDF');
    }

    const localPath = storageProvider.resolveLocalPath(exported.storageKey);
    if (!fs.existsSync(localPath)) {
      throw new AppError(404, 'Generated PDF file missing from storage');
    }

    const downloadName = sanitizeFilename(exported.title) + '.pdf';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
    return fs.createReadStream(localPath).pipe(res);
  } catch (err) {
    return next(err);
  }
}
