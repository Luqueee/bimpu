import { isRow } from '@luqu/runtime';
import type { DatabaseClient, DatabaseSchema, Row, TableSchema } from '@luqu/runtime';
import { loadPostgres } from './loader';

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;

function tableOf<S extends DatabaseSchema, T extends keyof S & string>(schema: S, name: T): S[T] {
  if (!Object.hasOwn(schema, name)) throw new Error(`Unknown table: ${name}`);
  return schema[name];
}
function comparable(table: TableSchema, name: string): boolean {
  const column = Object.hasOwn(table.columns, name) ? table.columns[name] : undefined;
  return column !== undefined && column.type !== 'json' && column.type !== 'bytes';
}

function filter(table: TableSchema, where: unknown): { sql: string; values: unknown[] } {
  const values: unknown[] = [];
  const terms: string[] = [];
  if (where === undefined) return { sql: '', values };
  if (typeof where !== 'object' || where === null) throw new Error('Invalid filter');
  for (const [name, value] of Object.entries(where)) {
    if (!comparable(table, name)) throw new Error(`Invalid filter column: ${name}`);
    if (value === undefined) continue;
    if (value === null) terms.push(`${quote(name)} IS NULL`);
    else {
      values.push(value);
      terms.push(`${quote(name)} = $${values.length}`);
    }
  }
  return { sql: terms.length ? ` WHERE ${terms.join(' AND ')}` : '', values };
}

function keyFilter(
  table: TableSchema,
  name: string,
  key: unknown,
): { sql: string; values: unknown[] } {
  if (!table.primaryKey.length) throw new Error(`Table ${name} has no primary key`);
  const values = table.primaryKey.map((column) => {
    if (table.primaryKey.length === 1) return key;
    if (
      typeof key !== 'object' ||
      key === null ||
      !Object.hasOwn(key, column) ||
      Reflect.get(key, column) === undefined
    ) {
      throw new Error(`Missing primary key column ${column} for table ${name}`);
    }
    const value: unknown = Reflect.get(key, column);
    return value;
  });
  return {
    sql: ` WHERE ${table.primaryKey.map((column, i) => `${quote(column)} = $${i + 1}`).join(' AND ')}`,
    values,
  };
}
function checked<T extends TableSchema>(
  table: T,
  name: string,
  rows: readonly unknown[],
): Row<T>[] {
  return rows.map((row) => {
    if (!isRow(table, row))
      throw new Error(`Table ${name}: generated schema is probably stale; run luqu introspect`);
    return row;
  });
}

async function connect(outputs: Readonly<Record<string, string>>) {
  const Client = await loadPostgres();
  let client: InstanceType<typeof Client> | undefined;
  try {
    client = new Client({ connectionString: outputs.url });
    await client.connect();
    return client;
  } catch {
    if (client) await client.end().catch(() => {});
    throw new Error('Postgres client connection failed');
  }
}

/**
 * Opens a read-only PostgreSQL client for a generated database schema.
 *
 * @typeParam S - The generated schema type.
 * @param outputs - Resource outputs containing the connection URL.
 * @param schema - The generated table and column definitions.
 * @returns A connected client, disposed by its owning scope.
 * @throws If the driver cannot be loaded or the connection fails.
 * @remarks Queries use parameters and quote schema identifiers; dispose the client to close its connection.
 * @example
 * ```ts
 * const client = await postgresClient({ url }, schema);
 * await client.find('users');
 * await client[Symbol.asyncDispose]();
 * ```
 */
export async function postgresClient<S extends DatabaseSchema>(
  outputs: Readonly<Record<string, string>>,
  schema: S,
): Promise<DatabaseClient<S>> {
  const client = await connect(outputs);
  let disposed = false;
  return {
    async get(table, key) {
      const definition = tableOf(schema, table);
      const where = keyFilter(definition, table, key);
      const result = await client.query(
        `SELECT * FROM ${quote(table)}${where.sql} LIMIT 1`,
        where.values,
      );
      return checked(definition, table, result.rows)[0];
    },
    async find(table, where) {
      const definition = tableOf(schema, table);
      const condition = filter(definition, where);
      const order = definition.primaryKey.length
        ? ` ORDER BY ${definition.primaryKey.map(quote).join(', ')}`
        : '';
      const result = await client.query(
        `SELECT * FROM ${quote(table)}${condition.sql}${order}`,
        condition.values,
      );
      return checked(definition, table, result.rows);
    },
    async count(table, where) {
      const definition = tableOf(schema, table);
      const condition = filter(definition, where);
      const result = await client.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM ${quote(table)}${condition.sql}`,
        condition.values,
      );
      const count = result.rows[0]?.count;
      if (count === undefined) throw new Error(`Count failed for table ${table}`);
      return count;
    },
    async [Symbol.asyncDispose]() {
      if (disposed) return;
      disposed = true;
      await client.end();
    },
  };
}
