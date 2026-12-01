import type { ErrorRequestHandler, RequestHandler } from 'express';
import { MulterError } from 'multer';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { AppError } from '../lib/errors';
import { formatZodIssues } from './validate';

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: `Route ${req.method} ${req.path} not found` },
    requestId: res.locals.requestId,
  });
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  let status = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'Internal server error';
  let details: unknown;

  if (err instanceof AppError) {
    ({ status, code, message, details } = err);
  } else if (err instanceof ZodError) {
    status = 400;
    code = 'VALIDATION_ERROR';
    message = 'Invalid request';
    details = formatZodIssues(err);
  } else if (err instanceof MulterError) {
    status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    code = err.code === 'LIMIT_FILE_SIZE' ? 'PAYLOAD_TOO_LARGE' : 'INVALID_UPLOAD';
    message = err.message;
  } else if (err?.type === 'entity.parse.failed') {
    status = 400;
    code = 'INVALID_JSON';
    message = 'Request body is not valid JSON';
  } else if (err?.type === 'entity.too.large') {
    status = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'Request body too large';
  } else if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    status = 409;
    code = 'ALREADY_EXISTS';
    message = 'A record with this identifier already exists';
  } else if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
    status = 400;
    code = 'INVALID_REFERENCE';
    message = 'Referenced record does not exist';
  } else if (err instanceof Prisma.PrismaClientInitializationError) {
    status = 503;
    code = 'DATABASE_UNAVAILABLE';
    message = 'Database is unavailable';
  }

  // Log only error metadata, never the request body.
  if (status >= 500 && !(err instanceof AppError)) {
    (req as any).log?.error({ err: { name: err?.name, message: err?.message, stack: err?.stack } }, 'unhandled error');
  } else if (status >= 500) {
    (req as any).log?.warn({ code }, 'request failed');
  }

  res.status(status).json({
    error: { code, message, ...(details !== undefined ? { details } : {}) },
    requestId: res.locals.requestId,
  });
};
