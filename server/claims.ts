// The claim rules. Nothing here depends on Express or Node, so the browser demo runs this same code.
import { z } from 'zod';
import { CATEGORIES, type Claim, type ClaimDetail, type ClaimEvent, type Status, type Summary, type User } from '../shared/types.ts';
import type { Db } from './db.ts';
import { HttpError } from './http-error.ts';
import { checkPolicy } from './policy.ts';
import { assertRole } from './roles.ts';
import { amountInPaise, todayInIndia } from './validation.ts';

export interface ReceiptFile {
  name: string;
  bytes: Uint8Array;
}

/** Reads the real file type from its first bytes. The browser's claimed type can be faked. */
function detectType(bytes: Uint8Array): string | undefined {
  const startsWith = (...signature: number[]) => signature.every((byte, i) => bytes[i] === byte);
  if (startsWith(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (startsWith(0x25, 0x50, 0x44, 0x46, 0x2d)) return 'application/pdf'; // %PDF-
}

const claimBody = z.object({
  title: z.string().trim().min(3, 'Describe the expense in at least 3 characters.').max(120),
  category: z.enum(CATEGORIES, 'Choose a category.'),
  amount: amountInPaise,
  spentOn: z.iso.date('Enter a valid date.').refine((d) => d <= todayInIndia(), 'The date cannot be in the future.'),
  policyReason: z.string().trim().max(500).default(''),
});
const decisionBody = z
  .object({ decision: z.enum(['approved', 'rejected']), note: z.string().trim().max(500).default('') })
  .refine((b) => b.decision === 'approved' || b.note, 'Give a reason for rejecting the claim.');
const statusFilter = z.enum(['pending', 'approved', 'rejected']).nullish();

const CLAIM_COLUMNS = `c.id, u.name AS "employeeName", c.title, c.category, c.amount_paise AS "amountPaise",
  to_char(c.spent_on, 'YYYY-MM-DD') AS "spentOn", c.status, c.created_at AS "createdAt",
  c.policy_flags AS "policyFlags"`;

// Everyone is limited to their own company. Within it, employees see only their own claims and managers see all.
// Every read below uses this rule, with "u" as the employee who made the claim.
const VISIBLE = `u.company_id = $1 AND ($2 = 'manager' OR c.employee_id = $3)`;
const viewer = (user: User) => [user.companyId, user.role, user.id];

function claimId(raw: unknown): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw new HttpError(404, 'Claim not found.');
  return id;
}

export function listClaims(db: Db, user: User, status: unknown): Promise<Claim[]> {
  return db.query<Claim>(
    `SELECT ${CLAIM_COLUMNS} FROM claims c JOIN users u ON u.id = c.employee_id
     WHERE ${VISIBLE} AND ($4::text IS NULL OR c.status = $4) ORDER BY c.id DESC`,
    [...viewer(user), statusFilter.parse(status) ?? null],
  );
}

export async function submitClaim(db: Db, user: User, input: unknown, file?: ReceiptFile): Promise<{ id: number }> {
  assertRole(user, 'employee');
  const body = claimBody.parse(input);
  if (!file) throw new HttpError(400, 'Attach a receipt.');
  const type = detectType(file.bytes);
  if (!type) throw new HttpError(400, 'The receipt must be a JPG, PNG or PDF.');

  // The claim, its receipt and its first history entry are saved together or not at all.
  return db.transaction(async (tx) => {
    const flags = await checkPolicy(tx, {
      companyId: user.companyId, employeeId: user.id, category: body.category, amountPaise: body.amount, spentOn: body.spentOn,
    });
    if (flags.length && !body.policyReason) throw new HttpError(422, `${flags.join(' ')} Add a reason to submit it anyway.`);
    const [claim] = await tx.query<{ id: number }>(
      `INSERT INTO claims (employee_id, title, category, amount_paise, spent_on, policy_flags, policy_reason)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [user.id, body.title, body.category, body.amount, body.spentOn, flags, flags.length ? body.policyReason : null],
    );
    await tx.query('INSERT INTO receipts (claim_id, file_name, mime_type, content) VALUES ($1, $2, $3, $4)', [
      claim.id, file.name.slice(0, 200), type, file.bytes,
    ]);
    await tx.query(`INSERT INTO claim_events (claim_id, actor_id, action) VALUES ($1, $2, 'submitted')`, [claim.id, user.id]);
    return claim;
  });
}

export async function getClaim(db: Db, user: User, rawId: unknown): Promise<ClaimDetail> {
  const id = claimId(rawId);
  const [claim] = await db.query<Omit<ClaimDetail, 'events'>>(
    `SELECT ${CLAIM_COLUMNS}, r.file_name AS "receiptName", r.mime_type AS "receiptType", c.policy_reason AS "policyReason"
     FROM claims c JOIN users u ON u.id = c.employee_id JOIN receipts r ON r.claim_id = c.id
     WHERE ${VISIBLE} AND c.id = $4`,
    [...viewer(user), id],
  );
  if (!claim) throw new HttpError(404, 'Claim not found.');
  const events = await db.query<ClaimEvent>(
    `SELECT e.id, e.action, u.name AS "actorName", e.note, e.created_at AS "createdAt"
     FROM claim_events e JOIN users u ON u.id = e.actor_id WHERE e.claim_id = $1 ORDER BY e.id`,
    [id],
  );
  return { ...claim, events };
}

export async function getReceipt(db: Db, user: User, rawId: unknown): Promise<{ type: string; content: Uint8Array }> {
  const [receipt] = await db.query<{ type: string; content: Uint8Array }>(
    `SELECT r.mime_type AS type, r.content FROM receipts r JOIN claims c ON c.id = r.claim_id
     JOIN users u ON u.id = c.employee_id WHERE ${VISIBLE} AND c.id = $4`,
    [...viewer(user), claimId(rawId)],
  );
  if (!receipt) throw new HttpError(404, 'Claim not found.');
  return receipt;
}

export async function decideClaim(db: Db, user: User, rawId: unknown, input: unknown): Promise<void> {
  assertRole(user, 'manager');
  const id = claimId(rawId);
  const { decision, note } = decisionBody.parse(input);
  await db.transaction(async (tx) => {
    // "AND status = 'pending'" means that if two managers decide at once, only the first succeeds.
    const updated = await tx.query(
      `UPDATE claims c SET status = $1 FROM users u
       WHERE c.id = $2 AND c.status = 'pending' AND u.id = c.employee_id AND u.company_id = $3 RETURNING c.id`,
      [decision, id, user.companyId],
    );
    if (updated.length === 0) {
      const found = await tx.query(
        'SELECT c.id FROM claims c JOIN users u ON u.id = c.employee_id WHERE c.id = $1 AND u.company_id = $2', [id, user.companyId],
      );
      throw found.length ? new HttpError(409, 'This claim has already been decided.') : new HttpError(404, 'Claim not found.');
    }
    await tx.query('INSERT INTO claim_events (claim_id, actor_id, action, note) VALUES ($1, $2, $3, $4)', [
      id, user.id, decision, note || null,
    ]);
  });
}

export async function getSummary(db: Db, user: User): Promise<Summary> {
  const statuses = await db.query<{ status: Status; count: number }>(
    `SELECT c.status, count(*)::int AS count FROM claims c JOIN users u ON u.id = c.employee_id
     WHERE ${VISIBLE} GROUP BY c.status`, viewer(user),
  );
  const byCategory = await db.query<Summary['byCategory'][number]>(
    `SELECT c.category, sum(c.amount_paise)::float8 AS "totalPaise" FROM claims c JOIN users u ON u.id = c.employee_id
     WHERE ${VISIBLE} AND c.status = 'approved' GROUP BY c.category ORDER BY 2 DESC`, viewer(user),
  );
  const counts = { pending: 0, approved: 0, rejected: 0 };
  for (const row of statuses) counts[row.status] = row.count;
  return { approvedPaise: byCategory.reduce((sum, row) => sum + row.totalPaise, 0), counts, byCategory };
}
