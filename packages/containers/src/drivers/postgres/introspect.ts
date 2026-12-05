import type { ColumnType, DatabaseSchema } from '@luqu/runtime';
import type { Client } from 'pg';
import { loadPostgres } from './loader';

type Column = { table_name: string; column_name: string; data_type: string; is_nullable: string };
type Key = { table_name: string; column_name: string };

function columnType(type: string): ColumnType {
  if (['smallint', 'integer', 'real', 'double precision'].includes(type)) return 'number';
  if (type === 'boolean') return 'boolean';
  if (['json', 'jsonb', 'ARRAY'].includes(type)) return 'json';
  if (['date', 'timestamp without time zone', 'timestamp with time zone'].includes(type))
    return 'date';
  if (type === 'bytea') return 'bytes';
  // pg returns bigint and numeric as strings; unknown types retain their textual representation.
  return 'string';
}

async function readCatalog(client: Client, schema: string): Promise<DatabaseSchema> {
  await client.connect();
  const columns = await client.query<Column>(
    `SELECT c.table_name, c.column_name, c.data_type, c.is_nullable
    FROM information_schema.columns c JOIN information_schema.tables t
      ON t.table_schema = c.table_schema AND t.table_name = c.table_name
    WHERE c.table_schema = $1 AND c.table_schema NOT IN ('pg_catalog', 'information_schema')
      AND t.table_type = 'BASE TABLE' ORDER BY c.table_name, c.column_name`,
    [schema],
  );
  const keys = await client.query<Key>(
    `SELECT k.table_name, k.column_name
    FROM information_schema.table_constraints t JOIN information_schema.key_column_usage k
      ON k.constraint_catalog = t.constraint_catalog AND k.constraint_schema = t.constraint_schema
      AND k.constraint_name = t.constraint_name AND k.table_name = t.table_name
    WHERE t.table_schema = $1 AND t.table_schema NOT IN ('pg_catalog', 'information_schema')
      AND t.constraint_type = 'PRIMARY KEY' ORDER BY k.table_name, k.ordinal_position`,
    [schema],
  );
  const tables = new Map<
    string,
    { columns: Map<string, { type: ColumnType; nullable: boolean }>; primaryKey: string[] }
  >();
  for (const column of columns.rows) {
    let table = tables.get(column.table_name);
    if (!table) {
      table = { columns: new Map(), primaryKey: [] };
      tables.set(column.table_name, table);
    }
    table.columns.set(column.column_name, {
      type: columnType(column.data_type),
      nullable: column.is_nullable === 'YES',
    });
  }
  for (const key of keys.rows) tables.get(key.table_name)?.primaryKey.push(key.column_name);
  return Object.fromEntries(
    [...tables].map(([name, table]) => [
      name,
      {
        columns: Object.fromEntries(table.columns),
        primaryKey: table.primaryKey,
      },
    ]),
  );
}

/**
 * Reads base tables and primary keys from a PostgreSQL schema.
 *
 * @param outputs - Acquired resource outputs, including its connection URL.
 * @param signal - Cancels the connection and queries.
 * @param options - Schema to read, defaulting to public.
 * @returns Tables and columns ordered by name, with primary keys in key order.
 * @throws If the driver is missing, the operation is aborted, or the database cannot be read.
 * @remarks PostgreSQL bigint and numeric values are strings in the default pg driver.
 * @example
 * ```ts
 * const schema = await introspectPostgres({ url: 'postgres://localhost/app' }, signal);
 * ```
 */
export async function introspectPostgres(
  outputs: Readonly<Record<string, string>>,
  signal: AbortSignal,
  options: { readonly schema?: string } = {},
): Promise<DatabaseSchema> {
  if (signal.aborted) throw new Error('Postgres schema introspection aborted');
  const Client = await loadPostgres();
  if (signal.aborted) throw new Error('Postgres schema introspection aborted');
  let client: Client;
  try {
    client = new Client({ connectionString: outputs.url });
  } catch {
    throw new Error('Postgres schema introspection failed');
  }
  let rejectAbort: ((reason: Error) => void) | undefined;
  const aborted = new Promise<never>((_, reject) => {
    rejectAbort = reject;
  });
  const abort = () => rejectAbort?.(new Error('Postgres schema introspection aborted'));
  signal.addEventListener('abort', abort, { once: true });
  try {
    if (signal.aborted) abort();
    return await Promise.race([readCatalog(client, options.schema ?? 'public'), aborted]);
  } catch {
    if (signal.aborted) throw new Error('Postgres schema introspection aborted');
    throw new Error('Postgres schema introspection failed');
  } finally {
    signal.removeEventListener('abort', abort);
    await client.end().catch(() => {});
  }
}
