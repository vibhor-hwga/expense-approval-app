import type { Request, RequestHandler } from 'express';
import type { Db } from './db.ts';
import { HttpError } from './http-error.ts';

/** Allows `max` hits per key in each time window. Counts are in memory, which suits a single server. */
export class Limiter {
  private hits = new Map<string, { count: number; resetAt: number }>();
  private max: number;
  private windowMs: number;
  constructor(max: number, minutes: number) {
    this.max = max;
    this.windowMs = minutes * 60_000;
  }
  private current(key: string) {
    const now = Date.now();
    if (this.hits.size > 10_000) for (const [k, hit] of this.hits) if (hit.resetAt <= now) this.hits.delete(k);
    const hit = this.hits.get(key);
    if (hit && hit.resetAt > now) return hit;
    const fresh = { count: 0, resetAt: now + this.windowMs };
    this.hits.set(key, fresh);
    return fresh;
  }
  check(key: string): void {
    if (this.current(key).count >= this.max) throw new HttpError(429, 'Too many attempts. Please try again later.');
  }
  add(key: string): void {
    this.current(key).count++;
  }
  clear(key: string): void {
    this.hits.delete(key);
  }
}

/** Render's proxy puts the visitor's address in this header; anywhere else a visitor could fake it. */
export function visitorAddress(req: Request): string {
  const forwarded = process.env.RENDER && req.headers['cf-connecting-ip'];
  return typeof forwarded === 'string' ? forwarded : (req.ip ?? 'unknown');
}

export function limitVisitors(limiter: Limiter): RequestHandler {
  return (req, _res, next) => {
    const key = visitorAddress(req);
    limiter.check(key);
    limiter.add(key);
    next();
  };
}

/** Refuses new data when the database is nearly full, because free databases are small. */
export async function checkSpace(db: Db): Promise<void> {
  const [{ mb }] = await db.query<{ mb: number }>('SELECT (pg_database_size(current_database()) / 1048576)::int AS mb');
  if (mb >= Number(process.env.MAX_DB_MB ?? 400)) {
    throw new HttpError(507, 'Storage is full, so new data cannot be saved right now.');
  }
}

export function requireSpace(db: Db): RequestHandler {
  return async (_req, _res, next) => {
    await checkSpace(db);
    next();
  };
}
