/** The kinds of value a column holds in TypeScript, whatever its database type is. */
export type ColumnType = 'string' | 'number' | 'boolean' | 'json' | 'date' | 'bytes';

/** One column of a table. */
export interface ColumnSchema {
  readonly type: ColumnType;
  /** Whether the column accepts `NULL`, so its value is `T | null`. */
  readonly nullable: boolean;
}

/** One table: its columns by name and the columns of its primary key, in key order. */
export interface TableSchema {
  readonly columns: Readonly<Record<string, ColumnSchema>>;
  readonly primaryKey: readonly string[];
}

/** The tables of a database by name; what introspection reads and generation writes. */
export type DatabaseSchema = Readonly<Record<string, TableSchema>>;

type ValueOf<C extends ColumnSchema> = {
  string: string;
  number: number;
  boolean: boolean;
  json: unknown;
  date: Date;
  bytes: Uint8Array;
}[C['type']];

/**
 * The row type of a table: one property per column, `null` where the column is nullable.
 *
 * @typeParam T - A table of a {@link DatabaseSchema}, usually `typeof schema.users` of a generated file.
 */
export type Row<T extends TableSchema> = {
  readonly [K in keyof T['columns']]: T['columns'][K]['nullable'] extends true
    ? ValueOf<T['columns'][K]> | null
    : ValueOf<T['columns'][K]>;
};

type Comparable = 'string' | 'number' | 'boolean' | 'date';

/**
 * Equality filter of a table: columns and the value each must have (`null` matches `NULL`).
 * `json` and `bytes` columns cannot be compared and are not offered.
 */
export type Where<T extends TableSchema> = {
  readonly [
    K in keyof T['columns'] as T['columns'][K]['type'] extends Comparable ? K : never
  ]?: Row<T>[K & keyof Row<T>];
};

/** The primary key of a table: the value of a single-column key, or an object of its columns. */
export type Key<T extends TableSchema> = T['primaryKey'] extends readonly [infer K]
  ? K extends keyof Row<T>
    ? Row<T>[K]
    : never
  : Pick<Row<T>, T['primaryKey'][number] & keyof Row<T>>;

/**
 * Read-only access to the rows of a database, typed by its generated schema. For assertions on
 * persisted state; there are no writes.
 *
 * @typeParam S - The generated `schema`, so table names, keys, filters and rows are checked.
 * @remarks Disposing it (`await using`, or the scope that built it) closes its connection.
 */
export interface DatabaseClient<S extends DatabaseSchema> extends AsyncDisposable {
  /**
   * One row by primary key.
   *
   * @param table - A table of the schema; it needs a primary key.
   * @param key - The key value, or an object of the key columns when the key has several.
   * @returns The row, or `undefined` when none has that key.
   * @throws If the table has no primary key, or the row does not match the schema (stale `schema.ts`).
   */
  get<const T extends keyof S & string>(table: T, key: Key<S[T]>): Promise<Row<S[T]> | undefined>;
  /**
   * The rows whose columns equal the filter, ordered by primary key.
   *
   * @param table - A table of the schema.
   * @param where - Equality filter; every row when omitted.
   * @returns The rows.
   * @throws If a row does not match the schema (stale `schema.ts`).
   */
  find<const T extends keyof S & string>(
    table: T,
    where?: Where<S[T]>,
  ): Promise<readonly Row<S[T]>[]>;
  /**
   * How many rows equal the filter.
   *
   * @param table - A table of the schema.
   * @param where - Equality filter; every row when omitted.
   * @returns The count.
   */
  count<const T extends keyof S & string>(table: T, where?: Where<S[T]>): Promise<number>;
}

/**
 * Whether `value` has the shape the table declares: every column present with a value of its type,
 * `null` only where it is nullable. A guard, not a conversion: it is how a client tells a row it
 * can trust from a stale schema.
 *
 * @param table - The table of the generated schema.
 * @param value - A row as the driver returned it.
 * @returns `true` when `value` is a `Row<T>`.
 */
export function isRow<T extends TableSchema>(table: T, value: unknown): value is Row<T> {
  if (typeof value !== 'object' || value === null) return false;
  const check = {
    string: (v: unknown) => typeof v === 'string',
    number: (v: unknown) => typeof v === 'number',
    boolean: (v: unknown) => typeof v === 'boolean',
    date: (v: unknown) => v instanceof Date,
    bytes: (v: unknown) => v instanceof Uint8Array,
    json: () => true,
  };
  return Object.entries(table.columns).every(([name, column]) => {
    if (!Object.hasOwn(value, name)) return false;
    const cell: unknown = Reflect.get(value, name);
    return cell === null ? column.nullable : check[column.type](cell);
  });
}

/**
 * How a resource tells its schema, for `Luqu.introspect`. Only resources that hold structured data
 * (databases) offer it.
 */
export interface SchemaSource {
  /**
   * Command that brings the database to its current schema, run on this machine with the
   * connection URL in `DATABASE_URL`, after the resource is ready and before it is read.
   */
  readonly migrate?: readonly string[];
  /**
   * Reads the schema of the running resource.
   *
   * @param outputs - The outputs of the acquired resource, such as `url`.
   * @param signal - Aborts when the run is cancelled.
   * @returns The tables with their columns and primary keys.
   */
  introspect(
    outputs: Readonly<Record<string, string>>,
    signal: AbortSignal,
  ): Promise<DatabaseSchema>;
  /**
   * Opens read access to the running resource, typed by its generated schema; see `Luqu.bind` with `schema`.
   *
   * @param outputs - The outputs of the acquired resource, such as `url`.
   * @param schema - The generated `schema`, which names the tables, columns and keys to read.
   * @returns The client; the scope that holds it disposes it.
   */
  client?<S extends DatabaseSchema>(
    outputs: Readonly<Record<string, string>>,
    schema: S,
  ): Promise<DatabaseClient<S>>;
}
