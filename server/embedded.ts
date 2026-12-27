import type { PGlite } from '@electric-sql/pglite';
import type { Db } from './db.ts';

/** Gives PGlite the same interface as a PostgreSQL server. Works in Node and in the browser. */
export function wrapPglite(lite: PGlite): Db {
  return {
    query: async <T>(sql: string, params?: unknown[]) => (await lite.query<T>(sql, params)).rows,
    transaction: (fn) =>
      lite.transaction((tx) =>
        fn({ query: async <T>(sql: string, params?: unknown[]) => (await tx.query<T>(sql, params)).rows }),
      ),
    close: () => lite.close(),
  };
}
