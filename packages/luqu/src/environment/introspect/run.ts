import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { DatabaseSchema, SchemaSource } from '@luqu/runtime';
import { renderSchema } from './render';

/** Options of `Luqu.introspect`. */
export interface IntrospectOptions {
  /** Directory that holds the generated files; the schema goes to `<dir>/<name>/schema.ts`. */
  readonly dir: string;
  /** Compare with the file on disk instead of writing it; see {@link IntrospectResult.stale}. */
  readonly check?: boolean;
  /** Directory the migration command runs in; defaults to the working directory. */
  readonly cwd?: string;
  /** Cancels the run and releases the database. */
  readonly signal?: AbortSignal;
}

/** What `Luqu.introspect` reports. */
export interface IntrospectResult {
  /** The generated file: written, or compared with when `check` was set. */
  readonly path: string;
  /** What was read from the database. */
  readonly schema: DatabaseSchema;
  /** The file is missing or differs from the schema; with `check` nothing was written. */
  readonly stale: boolean;
}

/** Runs the migration command of a resource on this machine, with the database URL in its environment. */
function migrate(
  command: readonly string[],
  url: string,
  cwd: string | undefined,
  signal: AbortSignal,
) {
  const [program, ...args] = command;
  return new Promise<void>((done, fail) => {
    if (program === undefined) return done();
    const child = spawn(program, args, {
      signal,
      stdio: 'inherit',
      ...(cwd === undefined ? {} : { cwd }),
      env: { ...process.env, DATABASE_URL: url },
    });
    child.once('error', fail);
    child.once('close', (code) =>
      code === 0 ? done() : fail(new Error(`The migration command failed with exit code ${code}`)),
    );
  });
}

/** The text of the file at `path`, or `undefined` when there is none. */
async function current(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined;
    throw error;
  }
}

/**
 * Brings a running database to its current schema, reads it and writes or checks its `schema.ts`.
 *
 * @param source - The `schema` of the resource: its migration command and its reader.
 * @param outputs - The outputs of the acquired resource; `url` is handed to the migration.
 * @param target - The binding `name` and the options of the run.
 * @returns The file, the schema and whether it was stale.
 * @throws If the migration fails or the schema cannot be read or written.
 */
export async function runIntrospection(
  source: SchemaSource,
  outputs: Readonly<Record<string, string>>,
  target: { readonly name: string } & IntrospectOptions,
): Promise<IntrospectResult> {
  const signal = target.signal ?? new AbortController().signal;
  if (source.migrate) {
    const url = outputs['url'];
    if (url === undefined)
      throw new Error(`"${target.name}" has no url output to hand to its migration`);
    await migrate(source.migrate, url, target.cwd, signal);
  }
  const schema = await source.introspect(outputs, signal);
  const path = join(target.dir, target.name, 'schema.ts');
  const text = renderSchema(target.name, schema);
  const stale = (await current(path)) !== text;
  if (stale && !target.check) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, text);
  }
  return { path, schema, stale: stale && Boolean(target.check) };
}
