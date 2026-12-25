import { NextFunction, Request, Response } from 'express';
import { MulterError } from 'multer';
import { env } from '../config/env';
import { ApiError } from '../utils/errors';

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({ error: { message: 'Resource not found.', code: 'NOT_FOUND' } });
}

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) return;

  if (err instanceof ApiError) {
    res.status(err.status).json({
      error: { message: err.message, code: err.code || 'ERROR', details: err.details },
    });
    return;
  }

  if (err instanceof MulterError) {
    const messages: Record<string, string> = {
      LIMIT_FILE_SIZE: `Image is too large. The maximum size is ${env.maxUploadMb} MB per image.`,
      LIMIT_FILE_COUNT: 'Too many images were uploaded.',
      LIMIT_UNEXPECTED_FILE: 'Unexpected file field in the upload.',
    };
    res.status(400).json({
      error: { message: messages[err.code] || 'Upload failed. Please check the files and try again.', code: 'UPLOAD_ERROR' },
    });
    return;
  }

  // Body parser errors (malformed JSON)
  if (err?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    res.status(400).json({ error: { message: 'Request body is not valid JSON.', code: 'BAD_JSON' } });
    return;
  }
  if (err?.type === 'entity.too.large') {
    res.status(413).json({ error: { message: 'Request is too large.', code: 'TOO_LARGE' } });
    return;
  }

  if (err?.name === 'ValidationError' && err?.errors) {
    const fields: Record<string, string> = {};
    for (const key of Object.keys(err.errors)) fields[key] = err.errors[key].message;
    res.status(400).json({
      error: { message: 'Some fields are invalid. Please check the form and try again.', code: 'VALIDATION_ERROR', details: fields },
    });
    return;
  }
  if (err?.name === 'CastError') {
    res.status(400).json({ error: { message: 'Invalid identifier in request.', code: 'BAD_ID' } });
    return;
  }
  if (err?.code === 11000) {
    res.status(409).json({
      error: { message: 'A record with these details already exists.', code: 'DUPLICATE' },
    });
    return;
  }

  // eslint-disable-next-line no-console
  console.error('[error]', err?.message || err);
  res.status(500).json({
    error: { message: 'Something went wrong on the server. Please try again later.', code: 'SERVER_ERROR' },
  });
}
