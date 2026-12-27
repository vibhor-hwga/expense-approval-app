// Creates demo accounts for local use. Run once with: npm run seed (while the app is stopped)
import { hashPassword } from './auth.ts';
import { openDb } from './db.ts';

if (process.env.NODE_ENV === 'production') throw new Error('Demo accounts must not be created in production.');
const PASSWORD = 'demo-pass-123';
const users = [
  ['Asha Employee', 'employee@example.com', 'employee'],
  ['Ravi Manager', 'manager@example.com', 'manager'],
];
const db = await openDb();
for (const [name, email, role] of users) {
  await db.query(
    'INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING',
    [name, email, await hashPassword(PASSWORD), role],
  );
}
await db.close();
console.log(`Demo accounts ready: ${users.map((u) => u[1]).join(', ')}. The password is in server/seed.ts.`);
