import { createApp } from './app.ts';
import { openDb } from './db.ts';

let secret = process.env.JWT_SECRET;
if (!secret) {
  if (process.env.NODE_ENV === 'production') throw new Error('Set JWT_SECRET before running in production.');
  secret = 'local-development-only-secret';
}
const db = await openDb();
const port = Number(process.env.PORT ?? 4000);
const server = createApp(db, secret).listen(port, '127.0.0.1', (error) => {
  if (error) throw error;
  console.log(`API running on http://localhost:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.closeAllConnections();
    server.close(() => void db.close().then(() => process.exit(0)));
  });
}
