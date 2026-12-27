// Companies, their people, and the one-click demo. Like claims.ts, this also runs in the browser demo.
import type { Role, TeamMember, User } from '../shared/types.ts';
import { decideClaim, submitClaim } from './claims.ts';
import type { Db, Queryable } from './db.ts';
import { HttpError } from './http-error.ts';
import { SAMPLE_RECEIPT_BASE64 } from './sample-receipt.ts';
import { todayInIndia } from './validation.ts';

/** Reads users in the shape the app uses. Add a WHERE clause after it. */
export const SELECT_USER = `SELECT u.id, u.name, u.email, u.role, u.company_id AS "companyId",
  c.name AS "companyName", c.is_demo AS demo FROM users u JOIN companies c ON c.id = u.company_id`;

interface NewUser {
  name: string;
  email: string;
  passwordHash: string | null;
  role: Role;
}

export async function addUser(tx: Queryable, companyId: number, user: NewUser): Promise<User> {
  const [added] = await tx.query<{ id: number }>(
    `INSERT INTO users (company_id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (email) DO NOTHING RETURNING id`,
    [companyId, user.name, user.email, user.passwordHash, user.role],
  );
  if (!added) throw new HttpError(409, 'An account with this email already exists.');
  return (await tx.query<User>(`${SELECT_USER} WHERE u.id = $1`, [added.id]))[0];
}

/** Creates a company with the default policy limits. */
export async function createCompany(tx: Queryable, name: string, isDemo = false): Promise<number> {
  const [company] = await tx.query<{ id: number }>(
    'INSERT INTO companies (name, is_demo) VALUES ($1, $2) RETURNING id', [name, isDemo],
  );
  await tx.query(
    `INSERT INTO policies (company_id, category, limit_paise)
     SELECT $1::integer, category, limit_paise FROM (VALUES
       ('Travel', 500000), ('Meals', 100000), ('Lodging', 600000), ('Office', 300000), ('Other', 200000)
     ) AS defaults (category, limit_paise)`,
    [company.id],
  );
  return company.id;
}

export const listTeam = (db: Db, user: User) =>
  db.query<TeamMember>('SELECT id, name, email, role FROM users WHERE company_id = $1 ORDER BY id', [user.companyId]);

/** Gives a visitor a private company with sample claims, so they never see another visitor's data. */
export async function createDemo(db: Db): Promise<{ employee: User; manager: User }> {
  await db.query(`DELETE FROM companies WHERE is_demo AND created_at < now() - interval '1 day'`);
  const people = await db.transaction(async (tx) => {
    const companyId = await createCompany(tx, 'Demo Company', true);
    const person = (name: string, role: Role) =>
      addUser(tx, companyId, { name, role, email: `${role}-${companyId}@demo.invalid`, passwordHash: null });
    return { employee: await person('Asha Employee', 'employee'), manager: await person('Ravi Manager', 'manager') };
  });

  const daysAgo = (days: number) => new Date(Date.parse(todayInIndia()) - days * 86_400_000).toISOString().slice(0, 10);
  const bytes = Uint8Array.from(atob(SAMPLE_RECEIPT_BASE64), (c) => c.charCodeAt(0));
  const samples = [
    { title: 'Flight to Mumbai', category: 'Travel', amount: '4850', spentOn: daysAgo(12), approve: true },
    { title: 'Office chair', category: 'Office', amount: '2600', spentOn: daysAgo(9), approve: true },
    { title: 'Client dinner', category: 'Meals', amount: '2400', spentOn: daysAgo(3), policyReason: 'Dinner with a client, 4 people' },
  ];
  for (const { approve, ...sample } of samples) {
    const { id } = await submitClaim(db, people.employee, sample, { name: 'sample-receipt.png', bytes });
    if (approve) await decideClaim(db, people.manager, id, { decision: 'approved' });
  }
  return people;
}

/** Finds the other demo user in the same demo company. */
export async function demoColleague(db: Db, user: User, role: Role): Promise<User | undefined> {
  if (!user.demo) return undefined;
  return (await db.query<User>(`${SELECT_USER} WHERE c.is_demo AND u.company_id = $1 AND u.role = $2`, [user.companyId, role]))[0];
}
