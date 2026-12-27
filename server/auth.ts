import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Router, type CookieOptions, type RequestHandler, type Response } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import type { Role, User } from '../shared/types.ts';
import type { Db } from './db.ts';
import { HttpError } from './http-error.ts';

const scryptAsync = promisify(scrypt) as (pw: string, salt: string, len: number) => Promise<Buffer>;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${(await scryptAsync(password, salt, 64)).toString('hex')}`;
}

async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(await scryptAsync(password, salt, 64), Buffer.from(hash, 'hex'));
}
// Checked when the email is unknown, so response time does not reveal who has an account.
const dummyHash = hashPassword(randomBytes(16).toString('hex'));

const COOKIE = 'session';
const cookieOptions: CookieOptions = {
  httpOnly: true, // page scripts cannot read the token
  sameSite: 'strict', // other sites cannot send requests as the user
  secure: process.env.NODE_ENV === 'production',
  path: '/',
};

function readCookie(header = ''): string | undefined {
  return header.split('; ').find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
}

/** Finds the signed-in user, or stops the request with 401. */
export function requireUser(db: Db, secret: string): RequestHandler {
  return async (req, res, next) => {
    let id: number;
    try {
      const payload = jwt.verify(readCookie(req.headers.cookie) ?? '', secret, { algorithms: ['HS256'] });
      id = Number(payload.sub);
    } catch {
      throw new HttpError(401, 'Please sign in.');
    }
    // The role comes from the database, not the token, so a role change applies at once.
    const [user] = await db.query<User>('SELECT id, name, email, role FROM users WHERE id = $1', [id]);
    if (!user) throw new HttpError(401, 'Please sign in.');
    res.locals.user = user;
    next();
  };
}

export function requireRole(role: Role): RequestHandler {
  return (_req, res, next) => {
    if (currentUser(res).role !== role) throw new HttpError(403, `Only a ${role} can do this.`);
    next();
  };
}

export const currentUser = (res: Response): User => res.locals.user as User;

const email = z.email('Enter a valid email.').max(200).transform((v) => v.toLowerCase());
const loginBody = z.object({ email, password: z.string().max(200) });
const signupBody = z.object({
  name: z.string().trim().min(2, 'Enter your name.').max(80),
  email,
  password: z.string().min(8, 'Use at least 8 characters for the password.').max(200),
});

export function authRoutes(db: Db, secret: string): Router {
  const router = Router();
  const signIn = (res: Response, user: User) => {
    const token = jwt.sign({}, secret, { subject: String(user.id), expiresIn: '8h' });
    res.cookie(COOKIE, token, { ...cookieOptions, maxAge: 8 * 60 * 60 * 1000 });
    return user;
  };

  // Sign-up always creates an employee. Letting people pick "manager" would let them approve claims.
  router.post('/signup', async (req, res) => {
    const body = signupBody.parse(req.body);
    const [user] = await db.query<User>(
      `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'employee')
       ON CONFLICT (email) DO NOTHING RETURNING id, name, email, role`,
      [body.name, body.email, await hashPassword(body.password)],
    );
    if (!user) throw new HttpError(409, 'An account with this email already exists.');
    res.status(201).json(signIn(res, user));
  });

  router.post('/login', async (req, res) => {
    const body = loginBody.parse(req.body);
    const [row] = await db.query<User & { password_hash: string }>(
      'SELECT id, name, email, role, password_hash FROM users WHERE email = $1',
      [body.email],
    );
    const ok = await checkPassword(body.password, row?.password_hash ?? (await dummyHash));
    if (!row || !ok) throw new HttpError(401, 'Wrong email or password.');
    res.json(signIn(res, { id: row.id, name: row.name, email: row.email, role: row.role }));
  });

  router.post('/logout', (_req, res) => {
    res.clearCookie(COOKIE, cookieOptions).status(204).end();
  });
  router.get('/me', requireUser(db, secret), (_req, res) => {
    res.json(currentUser(res));
  });
  return router;
}
