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
}
