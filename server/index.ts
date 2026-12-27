import { createApp } from './app.ts';
import { openDb } from './db.ts';

let secret = process.env.JWT_SECRET;
if (!secret) {
  if (process.env.NODE_ENV === 'production') throw new Error('Set JWT_SECRET before running in production.');
  secret = 'local-development-only-secret';
}
if (process.env.NODE_ENV === 'production' && !process.env.DATABASE_URL) throw new Error('Set DATABASE_URL before running in production.');
const db = await openDb();
// Hosts need the app to accept outside connections; on your own computer it stays private.
const host = process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1';
const port = Number(process.env.PORT ?? 4000);
const server = createApp(db, secret).listen(port, host, (error) => {
  if (error) throw error;
  console.log(`API running on http://localhost:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.closeAllConnections();
    server.close(() => void db.close().then(() => process.exit(0)));
  });
}
