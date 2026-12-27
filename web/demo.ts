// Demo mode, used only by the GitHub Pages build (npm run build:demo). There is no server there, so the
// same claim rules and SQL run in the browser on PGlite. Sign-in is replaced by choosing a sample user.
import { PGlite } from '@electric-sql/pglite';
import { ZodError } from 'zod';
import type { Role, User } from '../shared/types.ts';
import { decideClaim, getClaim, getReceipt, getSummary, listClaims, submitClaim } from '../server/claims.ts';
import type { Db } from '../server/db.ts';
import { wrapPglite } from '../server/embedded.ts';
import { HttpError } from '../server/http-error.ts';
import { listPolicies, setPolicy } from '../server/policy.ts';
import schema from '../server/schema.sql?raw';

let user: User | null = null;
const ready = start();

async function start(): Promise<Db> {
  const lite = await PGlite.create(); // in memory: refreshing the page starts again
  await lite.exec(schema);
  const db = wrapPglite(lite);
  const people = await db.query<User>(
    `INSERT INTO users (name, email, password_hash, role) VALUES
     ('Asha Employee', 'employee@example.com', '-', 'employee'), ('Ravi Manager', 'manager@example.com', '-', 'manager')
     RETURNING id, name, email, role`,
  );
  const [employee, manager] = people;
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  const samples = [
    { title: 'Flight to Mumbai', category: 'Travel', amount: '4850', spentOn: daysAgo(12) },
    { title: 'Office chair', category: 'Office', amount: '2600', spentOn: daysAgo(9) },
    { title: 'Client dinner', category: 'Meals', amount: '2400', spentOn: daysAgo(3), policyReason: 'Dinner with a client, 4 people' },
  ];
  const ids: number[] = [];
  for (const sample of samples) {
    const bytes = await sampleReceipt(sample.title, sample.amount);
    ids.push((await submitClaim(db, employee, sample, { name: 'sample-receipt.png', bytes })).id);
  }
  for (const id of ids.slice(0, 2)) await decideClaim(db, manager, id, { decision: 'approved' });
  return db;
}

async function sampleReceipt(title: string, amount: string): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = 360;
  canvas.height = 200;
  const draw = canvas.getContext('2d')!;
  draw.fillStyle = '#fff';
  draw.fillRect(0, 0, 360, 200);
  draw.fillStyle = '#1c2430';
  draw.font = '20px monospace';
  ['SAMPLE RECEIPT', title, `Total: Rs ${amount}`].forEach((line, i) => draw.fillText(line, 24, 50 + i * 45));
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  return new Uint8Array(await blob!.arrayBuffer());
}

/** Answers the same paths as the real API. */
export async function demoApi(path: string, body: unknown, method: string): Promise<unknown> {
  try {
    const db = await ready;
    const url = new URL(path, 'http://demo');
    const [, area, id, action] = url.pathname.split('/');

    if (area === 'auth') {
      if (id === 'login') [user] = await db.query<User>('SELECT id, name, email, role FROM users WHERE role = $1', [(body as { role: Role }).role]);
      if (id === 'logout') user = null;
      if (id === 'me' && !user) throw new HttpError(401, 'Please sign in.');
      return user;
    }
    if (!user) throw new HttpError(401, 'Please sign in.');
    if (area === 'summary') return await getSummary(db, user);
    if (area === 'policies') return await (method === 'PUT' ? setPolicy(db, user, body) : listPolicies(db));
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
  const { type, content } = await getReceipt(await ready, user!, id);
  return URL.createObjectURL(new Blob([new Uint8Array(content)], { type }));
}
