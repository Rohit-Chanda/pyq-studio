import { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { isAppError } from '../utils/errors';

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({
    error: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (isAppError(err)) {
    return res.status(err.statusCode).json({
      error: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
  }

  if (err instanceof multer.MulterError) {
    return res.status(400).json({
      error: err.code === 'LIMIT_FILE_SIZE'
        ? 'Uploaded file exceeds maximum allowed size'
        : `Upload error: ${err.message}`,
    });
  }

  console.error('[API Error]', err);
  return res.status(500).json({
    error: 'Internal server error',
  });
}
