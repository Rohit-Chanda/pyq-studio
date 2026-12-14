import { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/errors';
import { computeSha256, storageProvider } from '../../utils/storage';

const maxBytes = env.maxUploadSizeMb * 1024 * 1024;

export const pdfUploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: maxBytes,
    files: 10,
  },
  fileFilter: (_req, file, cb) => {
    const isPdfMime =
      file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf');
    if (!isPdfMime) {
      return cb(new AppError(400, `Only PDF files are allowed (received: ${file.originalname})`));
    }
    return cb(null, true);
  },
});

function isValidPdfBuffer(buffer: Buffer): boolean {
  if (buffer.length < 5) return false;
  return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

export async function uploadDocuments(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = req.user!.id;
    const filesInput = req.files as
      | Express.Multer.File[]
      | { files?: Express.Multer.File[]; file?: Express.Multer.File[] }
      | undefined;

    const uploadedFiles: Express.Multer.File[] = Array.isArray(filesInput)
      ? filesInput
      : [...(filesInput?.files || []), ...(filesInput?.file || [])];

    if (uploadedFiles.length === 0) {
      throw new AppError(400, 'Please attach at least one PDF file');
    }

    const autoStart = req.body?.autoStart === 'true' || req.body?.autoStart === true;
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
    const forceOcr = req.body?.forceOcr === 'true' || req.body?.forceOcr === true;
    const subjectId = typeof req.body?.subjectId === 'string' && req.body.subjectId ? req.body.subjectId : null;
    const chapterId = typeof req.body?.chapterId === 'string' && req.body.chapterId ? req.body.chapterId : null;

    const results: Array<{
      filename: string;
      status: 'uploaded' | 'duplicate' | 'invalid';
      message?: string;
      document?: unknown;
      job?: unknown;
    }> = [];

    for (const file of uploadedFiles) {
      if (!isValidPdfBuffer(file.buffer)) {
        results.push({
          filename: file.originalname,
          status: 'invalid',
          message: 'File header is not a valid PDF document',
        });
        continue;
      }

      const fileHashSha256 = computeSha256(file.buffer);
      const existing = await prisma.document.findFirst({
        where: { userId, fileHashSha256 },
      });

      if (existing) {
        results.push({
          filename: file.originalname,
          status: 'duplicate',
          message: `Duplicate of already uploaded file "${existing.originalFilename}"`,
          document: existing,
        });
        continue;
      }

      const stored = await storageProvider.saveFile('uploads', file.originalname, file.buffer);

      const document = await prisma.document.create({
        data: {
          userId,
          originalFilename: file.originalname,
          storedFilename: stored.storedFilename,
          storageKey: stored.storageKey,
          mimeType: 'application/pdf',
          fileSizeBytes: stored.sizeBytes,
          fileHashSha256,
          status: autoStart ? 'QUEUED' : 'UPLOADED',
        },
      });

      let job = null;
      if (autoStart) {
        job = await prisma.processingJob.create({
          data: {
            documentId: document.id,
            userId,
            jobType: 'EXTRACT_PYQ',
            status: 'QUEUED',
            progressPercent: 0,
            currentStep: 'Queued for extraction',
            payloadJson: {
              subjectId,
              chapterId,
              forceOcr,
              languageMode,
              extractionMode,
              customHeadings,
            },
          },
        });
      }

      results.push({
        filename: file.originalname,
        status: 'uploaded',
        document,
        job,
      });
    }

    const uploadedCount = results.filter((r) => r.status === 'uploaded').length;
    const statusCode = uploadedCount > 0 ? 201 : 200;

    return res.status(statusCode).json({
      results,
      uploadedCount,
    });
  } catch (err) {
    return next(err);
  }
}

export async function listDocuments(req: Request, res: Response, next: NextFunction) {
  try {
    const isAdmin = req.user!.role === 'ADMIN';
    const scopeAll = isAdmin && req.query.scope === 'all';

    const documents = await prisma.document.findMany({
      where: scopeAll ? {} : { userId: req.user!.id },
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, name: true, email: true } },
        processingJobs: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        _count: {
          select: { questions: true },
        },
      },
    });

    const docIds = documents.map((d) => d.id);
    const groupedCounts =
      docIds.length > 0
        ? await prisma.question.groupBy({
            by: ['documentId', 'verificationStatus'],
            where: { documentId: { in: docIds } },
            _count: { _all: true },
          })
        : [];

    const statsMap = new Map<
      string,
      { verified: number; unverified: number; rejected: number }
    >();
    for (const row of groupedCounts) {
      if (!row.documentId) continue;
      const entry = statsMap.get(row.documentId) || {
        verified: 0,
        unverified: 0,
        rejected: 0,
      };
      if (row.verificationStatus === 'VERIFIED') entry.verified = row._count._all;
      else if (row.verificationStatus === 'UNVERIFIED') entry.unverified = row._count._all;
      else if (row.verificationStatus === 'REJECTED') entry.rejected = row._count._all;
      statsMap.set(row.documentId, entry);
    }

    const enrichedDocuments = documents.map((doc) => {
      const total = doc._count.questions;
      const counts = statsMap.get(doc.id) || {
        verified: 0,
        unverified: 0,
        rejected: 0,
      };
      let reviewStatus: 'NO_QUESTIONS' | 'NOT_REVIEWED' | 'PARTIAL' | 'REVIEWED' =
        'NO_QUESTIONS';
      if (total > 0) {
        if (counts.unverified === 0) {
          reviewStatus = 'REVIEWED';
        } else if (counts.verified === 0 && counts.rejected === 0) {
          reviewStatus = 'NOT_REVIEWED';
        } else {
          reviewStatus = 'PARTIAL';
        }
      }
      return {
        ...doc,
        reviewSummary: {
          total,
          verified: counts.verified,
          unverified: counts.unverified,
          rejected: counts.rejected,
          status: reviewStatus,
        },
      };
    });

    return res.json({ documents: enrichedDocuments });
  } catch (err) {
    return next(err);
  }
}

export async function getDocument(req: Request, res: Response, next: NextFunction) {
  try {
    const documentId = String(req.params.id);
    const document = await prisma.document.findUnique({
      where: { id: documentId },
      include: {
        processingJobs: { orderBy: { createdAt: 'desc' } },
        _count: { select: { questions: true } },
      },
    });

    if (!document) {
      throw new AppError(404, 'Document not found');
    }

    if (document.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
      throw new AppError(403, 'You do not have access to this document');
    }

    return res.json({ document });
  } catch (err) {
    return next(err);
  }
}

export async function streamDocumentPdf(req: Request, res: Response, next: NextFunction) {
  try {
    const documentId = String(req.params.id);
    const document = await prisma.document.findUnique({ where: { id: documentId } });
    if (!document) {
      throw new AppError(404, 'Document not found');
    }
    if (document.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
      throw new AppError(403, 'You do not have access to this file');
    }

    const localPath = storageProvider.resolveLocalPath(document.storageKey);
    if (!fs.existsSync(localPath)) {
      throw new AppError(404, 'PDF file not found in storage');
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${document.storedFilename}"`);
    return fs.createReadStream(localPath).pipe(res);
  } catch (err) {
    return next(err);
  }
}

export async function streamDocumentPageImage(req: Request, res: Response, next: NextFunction) {
  try {
    const documentId = String(req.params.id);
    const pageNumber = Number(req.params.pageNumber);
    if (!Number.isInteger(pageNumber) || pageNumber < 1) {
      throw new AppError(400, 'Invalid page number');
    }

    const document = await prisma.document.findUnique({ where: { id: documentId } });
    if (!document) {
      throw new AppError(404, 'Document not found');
    }
    if (document.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
      throw new AppError(403, 'You do not have access to this file');
    }

    const storageKey = `processed/${document.id}/page_${pageNumber}.png`;
    const localPath = storageProvider.resolveLocalPath(storageKey);
    if (!fs.existsSync(localPath)) {
      throw new AppError(404, 'Page preview image has not been rendered yet');
    }

    res.setHeader('Content-Type', 'image/png');
    return fs.createReadStream(localPath).pipe(res);
  } catch (err) {
    return next(err);
  }
}

export async function streamDocumentDiagram(req: Request, res: Response, next: NextFunction) {
  try {
    const documentId = String(req.params.id);
    const filename = path.basename(String(req.params.filename));
    const document = await prisma.document.findUnique({ where: { id: documentId } });
    if (!document) {
      throw new AppError(404, 'Document not found');
    }
    if (document.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
      throw new AppError(403, 'You do not have access to this file');
    }

    const storageKey = `processed/${document.id}/diagrams/${filename}`;
    const localPath = storageProvider.resolveLocalPath(storageKey);
    if (!fs.existsSync(localPath)) {
      throw new AppError(404, 'Diagram image not found');
    }

    return res.sendFile(localPath);
  } catch (err) {
    return next(err);
  }
}

export async function deleteDocument(req: Request, res: Response, next: NextFunction) {
  try {
    const documentId = String(req.params.id);
    const document = await prisma.document.findUnique({ where: { id: documentId } });
    if (!document) {
      throw new AppError(404, 'Document not found');
    }

    if (document.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
      throw new AppError(403, 'You do not have permission to delete this document');
    }

    await storageProvider.deleteFile(document.storageKey);

    // Clean up processed page images and diagrams folder if present
    try {
      const processedDir = path.dirname(
        storageProvider.resolveLocalPath(`processed/${document.id}/page_1.png`),
      );
      if (fs.existsSync(processedDir)) {
        await fs.promises.rm(processedDir, { recursive: true, force: true });
      }
    } catch {
      // non-fatal cleanup
    }

    await prisma.$transaction([
      // Remove unbanked questions belonging to this document instead of leaving orphaned duplicates
      prisma.question.deleteMany({
        where: {
          documentId,
          bankItems: { none: {} },
        },
      }),
      prisma.document.delete({ where: { id: documentId } }),
    ]);

    return res.json({ message: 'Document deleted successfully' });
  } catch (err) {
    return next(err);
  }
}
