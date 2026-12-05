import type { Client } from 'pg';

/** Loads the optional PostgreSQL driver only when introspection is requested. */
export async function loadPostgres(): Promise<typeof Client> {
  try {
    const pg = await import('pg');
    // The optional peer must not be loaded when importing the containers package.
    return pg.Client;
  } catch {
    throw new Error('Install "pg" to use postgres schema introspection');
  }
}
