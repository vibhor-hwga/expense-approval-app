import { z } from 'zod';
import { CATEGORIES, type Category, type Policy, type User } from '../shared/types.ts';
import type { Db, Queryable } from './db.ts';
import { assertRole } from './roles.ts';
import { amountInPaise, todayInIndia } from './validation.ts';

export const MAX_AGE_DAYS = 30;
const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const DAY_MS = 24 * 60 * 60 * 1000;

interface NewClaim {
  companyId: number;
  employeeId: number;
  category: Category;
  amountPaise: number;
  spentOn: string;
}

/**
 * Checks a new claim against each rule and returns a sentence for every rule it breaks.
 * The sentences are saved with the claim, so changing a limit later does not rewrite old claims.
 */
export async function checkPolicy(tx: Queryable, claim: NewClaim): Promise<string[]> {
  const flags: string[] = [];

  // Rule 1: the amount must be within the category's limit. Exactly on the limit is fine.
  const [policy] = await tx.query<{ limitPaise: number }>(
    'SELECT limit_paise AS "limitPaise" FROM policies WHERE company_id = $1 AND category = $2', [claim.companyId, claim.category],
  );
  if (policy && claim.amountPaise > policy.limitPaise) {
    flags.push(`Over the ${rupees.format(policy.limitPaise / 100)} limit for ${claim.category}.`);
  }

  // Rule 2: expenses should be claimed soon after they happen.
  const age = (Date.parse(todayInIndia()) - Date.parse(claim.spentOn)) / DAY_MS;
  if (age > MAX_AGE_DAYS) flags.push(`Submitted ${age} days after the expense; the limit is ${MAX_AGE_DAYS} days.`);

  // Rule 3: the same amount, category and date is probably the same expense.
  // Rejected claims are ignored, because fixing and resubmitting one is normal.
  const [duplicate] = await tx.query<{ id: number }>(
    `SELECT id FROM claims WHERE employee_id = $1 AND category = $2 AND amount_paise = $3 AND spent_on = $4
     AND status <> 'rejected' ORDER BY id LIMIT 1`,
    [claim.employeeId, claim.category, claim.amountPaise, claim.spentOn],
  );
  if (duplicate) flags.push(`Possible duplicate of claim #${duplicate.id}.`);
  return flags;
}

const policyBody = z.object({ category: z.enum(CATEGORIES), limit: amountInPaise });

export const listPolicies = (db: Db, user: User) =>
  db.query<Policy>('SELECT category, limit_paise AS "limitPaise" FROM policies WHERE company_id = $1 ORDER BY category', [user.companyId]);

export async function setPolicy(db: Db, user: User, input: unknown): Promise<void> {
  assertRole(user, 'manager');
  const { category, limit } = policyBody.parse(input);
  await db.query('UPDATE policies SET limit_paise = $1 WHERE category = $2 AND company_id = $3', [limit, category, user.companyId]);
}
