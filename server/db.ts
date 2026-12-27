import { mkdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import { wrapPglite } from './embedded.ts';

export interface Queryable {
  query<T>(sql: string, params?: unknown[]): Promise<T[]>;
}
export interface Db extends Queryable {
  /** Runs fn in a transaction: everything is saved, or nothing is. */
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

/** A normal PostgreSQL server, used when DATABASE_URL is set. */
async function openServer(url: string): Promise<Db> {
  const pool = new pg.Pool({ connectionString: url });
  // Hosted databases close idle connections. Without this, that would crash the app.
  pool.on('error', (error) => console.error('Idle database connection closed:', error.message));
  await pool.query(schema);
  return {
    query: async <T>(sql: string, params?: unknown[]) => (await pool.query(sql, params)).rows as T[],
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn({
          query: async <T>(sql: string, params?: unknown[]) => (await client.query(sql, params)).rows as T[],
        });
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

/** PostgreSQL running inside Node (PGlite). No folder means in-memory, for tests. */
export async function openEmbedded(folder?: string): Promise<Db> {
  if (folder) mkdirSync(folder, { recursive: true });
  const lite = await PGlite.create(folder);
  await lite.exec(schema);
  return wrapPglite(lite);
}

export function openDb(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  return url ? openServer(url) : openEmbedded('data/db');
}
