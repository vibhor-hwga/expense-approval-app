import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import express from 'express';
import { authRoutes, requireUser } from './auth.ts';
import type { Db } from './db.ts';
import { errorHandler } from './errors.ts';
import { HttpError } from './http-error.ts';
import { apiRoutes } from './routes.ts';

export function createApp(db: Db, secret: string) {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    next();
  });
  app.use(express.json({ limit: '20kb' }));

  app.use('/api/auth', authRoutes(db, secret));
  app.use('/api', requireUser(db, secret), apiRoutes(db));
  app.use('/api', () => {
    throw new HttpError(404, 'Not found.');
  });

  const dist = resolve('dist'); // the built React app, if there is one
  if (existsSync(dist)) app.use(express.static(dist));
  app.use(errorHandler);
  return app;
}
