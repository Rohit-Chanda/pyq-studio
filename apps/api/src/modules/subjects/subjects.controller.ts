import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/errors';

export const createSubjectSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).optional(),
});

export const createChapterSchema = z.object({
  subjectId: z.string().uuid(),
  name: z.string().trim().min(2).max(120),
  orderIndex: z.number().int().min(0).optional(),
});

function toSlug(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export async function listSubjects(_req: Request, res: Response, next: NextFunction) {
  try {
    const subjects = await prisma.subject.findMany({
      orderBy: { name: 'asc' },
      include: {
        chapters: {
          orderBy: [{ orderIndex: 'asc' }, { name: 'asc' }],
        },
      },
    });
    return res.json({ subjects });
  } catch (err) {
    return next(err);
  }
}

export async function createSubject(req: Request, res: Response, next: NextFunction) {
  try {
    const { name, description } = req.body;
    const slug = toSlug(name);
    const existing = await prisma.subject.findFirst({
      where: { OR: [{ slug }, { name }] },
    });
    if (existing) {
      throw new AppError(409, 'Subject already exists');
    }
    const subject = await prisma.subject.create({
      data: { name, slug, description },
      include: { chapters: true },
    });
    return res.status(201).json({ subject });
  } catch (err) {
    return next(err);
  }
}

export async function createChapter(req: Request, res: Response, next: NextFunction) {
  try {
    const { subjectId, name, orderIndex } = req.body;
    const subject = await prisma.subject.findUnique({ where: { id: subjectId } });
    if (!subject) {
      throw new AppError(404, 'Subject not found');
    }
    const slug = toSlug(name);
    const existing = await prisma.chapter.findUnique({
      where: { subjectId_slug: { subjectId, slug } },
    });
    if (existing) {
      throw new AppError(409, 'Chapter already exists in this subject');
    }
    const chapter = await prisma.chapter.create({
      data: {
        subjectId,
        name,
        slug,
        orderIndex: orderIndex ?? 0,
      },
    });
    return res.status(201).json({ chapter });
  } catch (err) {
    return next(err);
  }
}
