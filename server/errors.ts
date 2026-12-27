import type { ErrorRequestHandler } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { HttpError } from './http-error.ts';

/** Turns any thrown error into a JSON reply without leaking internals. */
export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof HttpError) res.status(error.status).json({ error: error.message });
  else if (error instanceof ZodError) res.status(400).json({ error: error.issues[0].message });
  else if (error instanceof multer.MulterError) {
    const tooBig = error.code === 'LIMIT_FILE_SIZE';
    res.status(tooBig ? 413 : 400).json({ error: tooBig ? 'The receipt must be 5 MB or smaller.' : 'Invalid upload.' });
  } else if (error?.type === 'entity.parse.failed') res.status(400).json({ error: 'Invalid JSON.' });
  else {
    console.error(error);
    res.status(500).json({ error: 'Something went wrong.' });
  }
};
