import { RoleName } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/errors';

export const updateUserSchema = z.object({
  isActive: z.boolean().optional(),
  role: z.enum(['ADMIN', 'REGISTERED_USER']).optional(),
});

export const reviewPublicationSchema = z.object({
  reviewNotes: z.string().trim().max(1000).optional(),
});

export async function listUsers(_req: Request, res: Response, next: NextFunction) {
  try {
    const users = await prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        role: true,
        _count: {
          select: { documents: true, questionBanks: true, questions: true },
        },
      },
    });
    return res.json({
      users: users.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role.name,
        isActive: u.isActive,
        createdAt: u.createdAt,
        counts: u._count,
      })),
    });
  } catch (err) {
    return next(err);
  }
}

export async function updateUser(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    if (id === req.user!.id && req.body.isActive === false) {
      throw new AppError(400, 'Administrators cannot deactivate their own account');
    }

    const updateData: Record<string, unknown> = {};
    if (typeof req.body.isActive === 'boolean') {
      updateData.isActive = req.body.isActive;
    }
    if (req.body.role) {
      const roleRow = await prisma.role.findUnique({
        where: { name: req.body.role as RoleName },
      });
      if (!roleRow) throw new AppError(400, 'Role not found');
      updateData.roleId = roleRow.id;
    }

    const user = await prisma.user.update({
      where: { id },
      data: updateData,
      include: { role: true },
    });

    return res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role.name,
        isActive: user.isActive,
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function listPublicationRequests(_req: Request, res: Response, next: NextFunction) {
  try {
    const requests = await prisma.publication.findMany({
      orderBy: { submittedAt: 'desc' },
      include: {
        submittedBy: { select: { id: true, name: true, email: true } },
        reviewedBy: { select: { id: true, name: true } },
        questionBank: {
          include: {
            subject: { select: { name: true } },
            chapter: { select: { name: true } },
            _count: { select: { items: true } },
          },
        },
      },
    });
    return res.json({ requests });
  } catch (err) {
    return next(err);
  }
}

export async function approvePublication(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const pub = await prisma.publication.findUnique({ where: { id } });
    if (!pub) {
      throw new AppError(404, 'Publication request not found');
    }

    const [updatedPub] = await prisma.$transaction([
      prisma.publication.update({
        where: { id },
        data: {
          status: 'APPROVED',
          reviewedById: req.user!.id,
          reviewNotes: req.body?.reviewNotes ?? 'Approved for public library',
          reviewedAt: new Date(),
        },
      }),
      prisma.questionBank.update({
        where: { id: pub.questionBankId },
        data: {
          isPublic: true,
          status: 'APPROVED',
        },
      }),
      prisma.exportedPdf.updateMany({
        where: { questionBankId: pub.questionBankId },
        data: { isPublic: true },
      }),
    ]);

    return res.json({ publication: updatedPub });
  } catch (err) {
    return next(err);
  }
}

export async function rejectPublication(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const pub = await prisma.publication.findUnique({ where: { id } });
    if (!pub) {
      throw new AppError(404, 'Publication request not found');
    }

    const [updatedPub] = await prisma.$transaction([
      prisma.publication.update({
        where: { id },
        data: {
          status: 'REJECTED',
          reviewedById: req.user!.id,
          reviewNotes: req.body?.reviewNotes ?? 'Rejected by administrator',
          reviewedAt: new Date(),
        },
      }),
      prisma.questionBank.update({
        where: { id: pub.questionBankId },
        data: {
          isPublic: false,
          status: 'REJECTED',
        },
      }),
    ]);

    return res.json({ publication: updatedPub });
  } catch (err) {
    return next(err);
  }
}
