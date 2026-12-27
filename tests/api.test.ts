import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import type { Claim, ClaimDetail, Policy, Summary, TeamMember, User } from '../shared/types.ts';
import { createApp } from '../server/app.ts';
import { hashPassword } from '../server/auth.ts';
import { addUser } from '../server/companies.ts';
import { openDb, openEmbedded, type Db } from '../server/db.ts';
import { todayInIndia } from '../server/validation.ts';

let db: Db;
let server: Server;
let base: string;
const TODAY = todayInIndia();
const daysAgo = (days: number) => new Date(Date.parse(TODAY) - days * 86_400_000).toISOString().slice(0, 10);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

// Unique per run, so the tests can also run against a real PostgreSQL server (set TEST_DATABASE_URL).
const run = Date.now().toString(36);
const BOSS = { company: 'Test Company', name: 'Boss', email: `boss-${run}@example.com`, password: 'boss-password' };
let boss: string;

before(async () => {
  if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  db = process.env.TEST_DATABASE_URL ? await openDb() : await openEmbedded();
  server = await start();
  boss = cookieOf(await post('/auth/signup', BOSS));
});
async function start() {
  const started = createApp(db, 'test-secret').listen(0, '127.0.0.1');
  await new Promise((done) => started.once('listening', done));
  base = `http://127.0.0.1:${(started.address() as AddressInfo).port}/api`;
  return started;
}
after(async () => {
  server.closeAllConnections();
  server.close();
  await db.close();
});

const post = (path: string, body: unknown, cookie = '') =>
  fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie }, body: JSON.stringify(body) });
const put = (path: string, body: unknown, cookie: string) =>
  fetch(base + path, { method: 'PUT', headers: { 'Content-Type': 'application/json', cookie }, body: JSON.stringify(body) });
const get = (path: string, cookie = '') => fetch(base + path, { headers: { cookie } });
const cookieOf = (res: Response) => res.headers.get('set-cookie')!.split(';')[0];

let counter = 0;
/** Adds an employee straight to the database, because the API limits how many accounts one visitor can create. */
async function employee(): Promise<string> {
  const [{ company_id }] = await db.query<{ company_id: number }>('SELECT company_id FROM users WHERE email = $1', [BOSS.email]);
  const email = `p${++counter}-${run}@example.com`;
  await addUser(db, company_id, { name: 'Test Person', email, passwordHash: await hashed, role: 'employee' });
  return cookieOf(await post('/auth/login', { email, password: 'long-password' }));
}
const hashed = hashPassword('long-password');

function submit(cookie: string, fields: Record<string, string> = {}, file: Buffer | null = PNG) {
  const form = new FormData();
  const all = { title: 'Taxi to client', category: 'Travel', amount: '1250.50', spentOn: TODAY, ...fields };
  for (const [key, value] of Object.entries(all)) form.set(key, value);
  if (file) form.set('receipt', new Blob([new Uint8Array(file)], { type: 'image/png' }), 'taxi.png');
  return fetch(`${base}/claims`, { method: 'POST', headers: { cookie }, body: form });
}
const submitId = async (cookie: string, fields = {}) => ((await (await submit(cookie, fields)).json()) as { id: number }).id;

test('signing up creates a separate company that cannot see or change this one', async () => {
  const id = await submitId(await employee());
  const res = await post('/auth/signup', { ...BOSS, company: 'Rival', email: `rival-${run}@example.com` });
  assert.equal(((await res.json()) as User).role, 'manager');
  const rival = cookieOf(res);
  assert.deepEqual(await (await get('/claims', rival)).json(), []);
  assert.equal((await get(`/claims/${id}`, rival)).status, 404);
  assert.equal((await get(`/claims/${id}/receipt`, rival)).status, 404);
  assert.equal((await post(`/claims/${id}/decision`, { decision: 'approved' }, rival)).status, 404);
  assert.equal(((await (await get('/summary', rival)).json()) as Summary).counts.pending, 0);
  assert.equal((await put('/policies', { category: 'Meals', limit: '1' }, rival)).status, 204);
  const mine = (await (await get('/policies', boss)).json()) as Policy[];
  assert.equal(mine.find((p) => p.category === 'Meals')?.limitPaise, 100000);
  assert.ok(((await (await get('/auth/team', rival)).json()) as TeamMember[]).every((p) => p.name === 'Boss'));
});

test('a manager can add an employee, and an employee cannot', async () => {
  const person = { name: 'New Hire', email: `hire-${run}@example.com`, password: 'long-password', role: 'manager' };
  assert.equal((await post('/auth/team', person, boss)).status, 201);
  const login = await post('/auth/login', person);
  assert.equal(((await login.json()) as User).role, 'employee'); // the requested role is ignored
  const hire = cookieOf(login);
  assert.equal((await post('/auth/team', { ...person, email: 'x@example.com' }, hire)).status, 403);
  assert.equal((await get('/auth/team', hire)).status, 403);
});

test('wrong password, unknown email, missing and forged sessions are refused', async () => {
  assert.equal((await post('/auth/login', { email: BOSS.email, password: 'nope' })).status, 401);
  assert.equal((await post('/auth/login', { email: 'nobody@example.com', password: 'nope' })).status, 401);
  assert.equal((await get('/claims')).status, 401);
  assert.equal((await get('/claims', 'session=abc.def.ghi')).status, 401);
});

test('a duplicate email is refused, ignoring case, and leaves no empty company behind', async () => {
  const count = async () => (await db.query<{ n: number }>('SELECT count(*)::int AS n FROM companies'))[0].n;
  const before = await count();
  assert.equal((await post('/auth/signup', { ...BOSS, email: BOSS.email.toUpperCase() })).status, 409);
  assert.equal(await count(), before);
});

test('each demo visitor gets private sample data and can switch role', async () => {
  const visitor = cookieOf(await post('/auth/demo', { role: 'employee' }));
  const id = await submitId(visitor, { title: 'My demo claim' });
  const asManager = cookieOf(await post('/auth/demo', { role: 'manager' }, visitor));
  assert.equal((await post(`/claims/${id}/decision`, { decision: 'approved' }, asManager)).status, 204);
  assert.equal((await post('/auth/team', { name: 'Extra', email: 'extra@example.com', password: 'long-password' }, asManager)).status, 403);
  const other = cookieOf(await post('/auth/demo', { role: 'manager' }));
  const seen = (await (await get('/claims', other)).json()) as Claim[];
  assert.equal(seen.length, 3);
  assert.ok(seen.every((c) => c.title !== 'My demo claim'));
});

test('someone with a real account gets a separate demo, not a role change', async () => {
  const user = (await (await post('/auth/demo', { role: 'employee' }, boss)).json()) as User;
  assert.equal(user.demo, true);
  assert.equal(user.companyName, 'Demo Company');
});

test('old demos are deleted, and real companies are not', async () => {
  const old = cookieOf(await post('/auth/demo', { role: 'employee' }));
  await db.query(`UPDATE companies SET created_at = now() - interval '2 days'`);
  assert.equal((await post('/auth/demo', { role: 'employee' })).status, 200);
  assert.equal((await get('/claims', old)).status, 401);
  assert.equal((await get('/claims', boss)).status, 200);
});

test('repeated wrong passwords are blocked', async () => {
  const attempt = (password: string) => post('/auth/login', { email: `target-${run}@example.com`, password });
  for (let i = 0; i < 10; i++) assert.equal((await attempt('wrong')).status, 401);
  assert.equal((await attempt('wrong')).status, 429);
});

test('nothing is saved when storage is full', async () => {
  const me = await employee();
  process.env.MAX_DB_MB = '1';
  try {
    assert.equal((await submit(me)).status, 507);
    assert.equal((await post('/auth/demo', { role: 'employee' })).status, 507);
  } finally {
    delete process.env.MAX_DB_MB;
  }
});

test('a claim is submitted, approved and recorded in its history', async () => {
  const me = await employee();
  const id = await submitId(me);
  assert.equal((await post(`/claims/${id}/decision`, { decision: 'approved' }, boss)).status, 204);
  const claim = (await (await get(`/claims/${id}`, me)).json()) as ClaimDetail;
  assert.equal(claim.status, 'approved');
  assert.equal(claim.amountPaise, 125050);
  assert.equal(claim.spentOn, TODAY);
  assert.deepEqual(claim.policyFlags, []);
  assert.deepEqual(claim.events.map((e) => [e.action, e.actorName]), [['submitted', 'Test Person'], ['approved', 'Boss']]);
});

test('the receipt comes back unchanged', async () => {
  const me = await employee();
  const res = await get(`/claims/${await submitId(me)}/receipt`, me);
  assert.equal(res.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), PNG);
});

test('employees cannot see or decide claims they should not', async () => {
  const id = await submitId(await employee());
  const other = await employee();
  assert.equal((await get(`/claims/${id}`, other)).status, 404);
  assert.equal((await get(`/claims/${id}/receipt`, other)).status, 404);
  assert.deepEqual(await (await get('/claims', other)).json(), []);
  assert.equal((await post(`/claims/${id}/decision`, { decision: 'approved' }, other)).status, 403);
});

test('managers cannot submit claims', async () => {
  assert.equal((await submit(boss)).status, 403);
});

test('when two decisions arrive together, exactly one wins', async () => {
  const id = await submitId(await employee());
  const results = await Promise.all([
    post(`/claims/${id}/decision`, { decision: 'approved' }, boss),
    post(`/claims/${id}/decision`, { decision: 'rejected', note: 'Duplicate' }, boss),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [204, 409]);
  const claim = (await (await get(`/claims/${id}`, boss)).json()) as ClaimDetail;
  assert.equal(claim.events.length, 2);
});

test('rejecting needs a reason, and an unknown claim is not found', async () => {
  const id = await submitId(await employee());
  assert.equal((await post(`/claims/${id}/decision`, { decision: 'rejected', note: '  ' }, boss)).status, 400);
  assert.equal((await post('/claims/999999/decision', { decision: 'approved' }, boss)).status, 404);
  assert.equal((await get('/claims/abc', boss)).status, 404);
});

test('invalid claims are refused and save nothing', async () => {
  const me = await employee();
  const bad: Record<string, string>[] = [{ amount: '0' }, { amount: '-5' }, { amount: '1.234' }, { category: 'Yacht' }, { spentOn: '2999-01-01' }, { spentOn: '2026-02-30' }, { title: ' ' }];
  for (const fields of bad) assert.equal((await submit(me, fields)).status, 400, JSON.stringify(fields));
  assert.equal((await submit(me, {}, null)).status, 400);
  assert.equal((await submit(me, {}, Buffer.from('<script>alert(1)</script>'))).status, 400);
  assert.equal((await submit(me, {}, Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]))).status, 413);
  assert.deepEqual(await (await get('/claims', me)).json(), []);
});

test('the summary counts only approved money, and only what the user may see', async () => {
  const me = await employee();
  const [travel, meal] = [await submitId(me, { amount: '100.10' }), await submitId(me, { amount: '50', category: 'Meals' })];
  await submitId(me, { amount: '999' });
  for (const id of [travel, meal]) await post(`/claims/${id}/decision`, { decision: 'approved' }, boss);
  assert.deepEqual(await (await get('/summary', me)).json(), {
    approvedPaise: 15010,
    counts: { pending: 1, approved: 2, rejected: 0 },
    byCategory: [{ category: 'Travel', totalPaise: 10010 }, { category: 'Meals', totalPaise: 5000 }],
  } satisfies Summary);
  const pending = (await (await get('/claims?status=pending', me)).json()) as Claim[];
  assert.equal(pending.length, 1);
});

const detail = async (id: number, cookie: string) => (await (await get(`/claims/${id}`, cookie)).json()) as ClaimDetail;

test('a claim over the limit needs a reason, and exactly on the limit does not', async () => {
  const me = await employee();
  assert.equal((await submit(me, { category: 'Meals', amount: '1000' })).status, 201);
  assert.equal((await submit(me, { category: 'Meals', amount: '1000.01' })).status, 422);
  const id = await submitId(me, { category: 'Meals', amount: '1000.01', policyReason: 'Client dinner' });
  const claim = await detail(id, me);
  assert.equal(claim.policyFlags.length, 1);
  assert.match(claim.policyFlags[0], /limit for Meals/);
  assert.equal(claim.policyReason, 'Client dinner');
});

test('a claim is late after 30 days, not on day 30', async () => {
  const me = await employee();
  assert.equal((await submit(me, { spentOn: daysAgo(30) })).status, 201);
  assert.equal((await submit(me, { spentOn: daysAgo(31) })).status, 422);
});

test('a repeat claim is flagged, but not for another person or after a rejection', async () => {
  const me = await employee();
  const first = await submitId(me);
  assert.equal((await submit(me)).status, 422);
  assert.equal((await submit(await employee())).status, 201);
  await post(`/claims/${first}/decision`, { decision: 'rejected', note: 'Blurry receipt' }, boss);
  assert.equal((await submit(me)).status, 201);
});

test('only managers can change limits, and old claims keep their original flags', async () => {
  const me = await employee();
  const id = await submitId(me, { category: 'Office', amount: '3500', policyReason: 'New chair' });
  assert.equal((await put('/policies', { category: 'Office', limit: '9000' }, me)).status, 403);
  assert.equal((await put('/policies', { category: 'Office', limit: '0' }, boss)).status, 400);
  assert.equal((await put('/policies', { category: 'Office', limit: '9000' }, boss)).status, 204);
  assert.equal((await submit(me, { category: 'Office', amount: '8000' })).status, 201);
  assert.match((await detail(id, me)).policyFlags[0], /3,000/);
});
