// Demo mode, used only by the GitHub Pages build (npm run build:demo). There is no server there, so the
// same claim rules and SQL run in the browser on PGlite. Refreshing the page starts again.
import { PGlite } from '@electric-sql/pglite';
import { ZodError } from 'zod';
import type { Role, User } from '../shared/types.ts';
import { decideClaim, getClaim, getReceipt, getSummary, listClaims, submitClaim } from '../server/claims.ts';
import { createDemo, listTeam } from '../server/companies.ts';
import { wrapPglite } from '../server/embedded.ts';
import { HttpError } from '../server/http-error.ts';
import { listPolicies, setPolicy } from '../server/policy.ts';
import schema from '../server/schema.sql?raw';

let user: User | null = null;
const ready = start();

async function start() {
  const lite = await PGlite.create();
  await lite.exec(schema);
  const db = wrapPglite(lite);
  return { db, people: await createDemo(db) };
}

/** Answers the same paths as the real API. */
export async function demoApi(path: string, body: unknown, method: string): Promise<unknown> {
  try {
    const { db, people } = await ready;
    const url = new URL(path, 'http://demo');
    const [, area, id, action] = url.pathname.split('/');

    if (path === '/auth/demo') return (user = people[(body as { role: Role }).role]);
    if (path === '/auth/logout') return void (user = null);
    if (!user) throw new HttpError(401, 'Please sign in.');
    if (path === '/auth/me') return user;
    if (path === '/auth/team') return await listTeam(db, user);
    if (area === 'summary') return await getSummary(db, user);
    if (area === 'policies') return await (method === 'PUT' ? setPolicy(db, user, body) : listPolicies(db, user));
    if (action === 'decision') return await decideClaim(db, user, id, body);
    if (id) return await getClaim(db, user, id);
    if (method === 'GET') return await listClaims(db, user, url.searchParams.get('status'));

    const form = body as FormData;
    const file = form.get('receipt') as File;
    if (file.size > 5 * 1024 * 1024) throw new HttpError(413, 'The receipt must be 5 MB or smaller.');
    return await submitClaim(db, user, Object.fromEntries(form), { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
  } catch (error) {
    throw error instanceof ZodError ? new Error(error.issues[0].message) : error;
  }
}

export async function demoReceipt(id: number): Promise<string> {
  const { db } = await ready;
  const { type, content } = await getReceipt(db, user!, id);
  return URL.createObjectURL(new Blob([new Uint8Array(content)], { type }));
}
