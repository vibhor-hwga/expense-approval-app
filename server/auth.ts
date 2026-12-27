import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Router, type CookieOptions, type RequestHandler, type Response } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import type { Role, User } from '../shared/types.ts';
import { addUser, createCompany, createDemo, demoColleague, listTeam, SELECT_USER } from './companies.ts';
import type { Db } from './db.ts';
import { HttpError } from './http-error.ts';
import { Limiter, limitVisitors, checkSpace, requireSpace, visitorAddress } from './limits.ts';
import { assertRole } from './roles.ts';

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

/** Finds the signed-in user from the session cookie, if there is one. */
async function findUser(db: Db, secret: string, cookies?: string): Promise<User | undefined> {
  let id: number;
  try {
    id = Number(jwt.verify(readCookie(cookies) ?? '', secret, { algorithms: ['HS256'] }).sub);
  } catch {
    return undefined;
  }
  // The role comes from the database, not the token, so a role change applies at once.
  return (await db.query<User>(`${SELECT_USER} WHERE u.id = $1`, [id]))[0];
}

/** Continues only for a signed-in user. */
export function requireUser(db: Db, secret: string): RequestHandler {
  return async (req, res, next) => {
    const user = await findUser(db, secret, req.headers.cookie);
    if (!user) throw new HttpError(401, 'Please sign in.');
    res.locals.user = user;
    next();
  };
}

export function requireRole(role: Role): RequestHandler {
  return (_req, res, next) => {
    assertRole(currentUser(res), role);
    next();
  };
}

export const currentUser = (res: Response): User => res.locals.user as User;

const email = z.email('Enter a valid email.').max(200).transform((v) => v.toLowerCase());
const loginBody = z.object({ email, password: z.string().max(200) });
const personBody = z.object({
  name: z.string().trim().min(2, 'Enter a name.').max(80),
  email,
  password: z.string().min(8, 'Use at least 8 characters for the password.').max(200),
});
const signupBody = personBody.extend({ company: z.string().trim().min(2, 'Enter a company name.').max(80) });
const demoBody = z.object({ role: z.enum(['employee', 'manager']) });

export function authRoutes(db: Db, secret: string): Router {
  const router = Router();
  const signedIn = requireUser(db, secret);
  const space = requireSpace(db);
  const failedLogins = new Limiter(10, 15); // per email
  const newAccounts = limitVisitors(new Limiter(10, 60)); // per visitor
  const newDemos = new Limiter(20, 60); // per visitor

  const signIn = (res: Response, user: User) => {
    const token = jwt.sign({}, secret, { subject: String(user.id), expiresIn: '8h' });
    res.cookie(COOKIE, token, { ...cookieOptions, maxAge: 8 * 60 * 60 * 1000 });
    return user;
  };

  // Signing up creates a new, empty company with you as its manager. You cannot join someone else's.
  router.post('/signup', newAccounts, space, async (req, res) => {
    const { company, name, email, password } = signupBody.parse(req.body);
    const passwordHash = await hashPassword(password);
    const user = await db.transaction(async (tx) =>
      addUser(tx, await createCompany(tx, company), { name, email, passwordHash, role: 'manager' }),
    );
    res.status(201).json(signIn(res, user));
  });

  router.post('/login', async (req, res) => {
    const body = loginBody.parse(req.body);
    failedLogins.check(body.email);
    const [row] = await db.query<{ id: number; password_hash: string | null }>(
      'SELECT id, password_hash FROM users WHERE email = $1', [body.email],
    );
    const ok = await checkPassword(body.password, row?.password_hash ?? (await dummyHash));
    if (!row?.password_hash || !ok) {
      failedLogins.add(body.email);
      throw new HttpError(401, 'Wrong email or password.');
    }
    failedLogins.clear(body.email);
    res.json(signIn(res, (await db.query<User>(`${SELECT_USER} WHERE u.id = $1`, [row.id]))[0]));
  });

  // One-click demo. Someone already in a demo switches role and keeps their data.
  router.post('/demo', async (req, res) => {
    const { role } = demoBody.parse(req.body);
    const user = await findUser(db, secret, req.headers.cookie);
    let demoUser = user && (await demoColleague(db, user, role));
    if (!demoUser) {
      const visitor = visitorAddress(req);
      newDemos.check(visitor);
      newDemos.add(visitor);
      await checkSpace(db);
      demoUser = (await createDemo(db))[role];
    }
    res.json(signIn(res, demoUser));
  });

  router.post('/logout', (_req, res) => {
    res.clearCookie(COOKIE, cookieOptions).status(204).end();
  });
  router.get('/me', signedIn, (_req, res) => {
    res.json(currentUser(res));
  });

  router.get('/team', signedIn, requireRole('manager'), async (_req, res) => {
    res.json(await listTeam(db, currentUser(res)));
  });
  router.post('/team', signedIn, requireRole('manager'), newAccounts, space, async (req, res) => {
    if (currentUser(res).demo) throw new HttpError(403, 'Adding people is turned off in the demo.');
    const { name, email, password } = personBody.parse(req.body);
    await addUser(db, currentUser(res).companyId, { name, email, passwordHash: await hashPassword(password), role: 'employee' });
    res.status(201).json({});
  });
  return router;
}
