// Creates demo accounts for local use. Run once with: npm run seed (while the app is stopped)
import { hashPassword } from './auth.ts';
import { addUser, createCompany } from './companies.ts';
import { openDb } from './db.ts';

if (process.env.NODE_ENV === 'production') throw new Error('Demo accounts must not be created in production.');
const PASSWORD = 'demo-pass-123';
const db = await openDb();
const existing = await db.query(`SELECT id FROM users WHERE email = 'manager@example.com'`);
if (existing.length === 0) {
  const passwordHash = await hashPassword(PASSWORD);
  await db.transaction(async (tx) => {
    const company = await createCompany(tx, 'Example Company');
    await addUser(tx, company, { name: 'Ravi Manager', email: 'manager@example.com', passwordHash, role: 'manager' });
    await addUser(tx, company, { name: 'Asha Employee', email: 'employee@example.com', passwordHash, role: 'employee' });
  });
}
await db.close();
console.log('Demo accounts ready: employee@example.com, manager@example.com. The password is in server/seed.ts.');
