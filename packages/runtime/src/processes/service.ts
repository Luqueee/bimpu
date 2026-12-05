import type { Ref, Resource } from '../resources';
import type { ServiceProcess } from './model';
import { processProvider } from './provider';

export interface ServiceOptions {
  /** Executable and arguments; no shell is involved. */
  readonly command: readonly string[];
  /** Working directory; defaults to the current one. */
  readonly cwd?: string;
  /** Environment of the process; values may be references to other resources. */
  readonly env?: Readonly<Record<string, string | Ref>>;
  /** The process announces `LUQU_READY <url>` on stdout; Luqu then waits for `path` to answer 2xx. */
  readonly ready: { readonly path: string; readonly timeoutMs?: number };
}

/**
 * A local HTTP process that Luqu starts for the session and stops afterwards.
 *
 * The process picks its own port and prints `LUQU_READY http://127.0.0.1:<port>` on stdout; Luqu
 * then waits for `ready.path` to answer 2xx and exposes the base URL as the `url` output.
 *
 * @param options - Command, working directory, environment and readiness.
 * @returns A resource with the output `url`. Put references in `env` to start after other resources.
 * @example
 * ```ts
 * service({
 *   command: ['go', 'run', '.'],
 *   cwd: './backend',
 *   env: { DATABASE_URL: ref(db, 'url') },
 *   ready: { path: '/health' },
 * });
 * ```
 */
export function service(options: ServiceOptions): Resource<{ url: string }, ServiceProcess> {
  const config: ServiceProcess = {
    cwd: options.cwd ?? process.cwd(),
    command: options.command,
    ready: { path: options.ready.path, timeoutMs: options.ready.timeoutMs ?? 30_000 },
  };
  return { kind: 'process', provider: processProvider, config, inputs: options.env ?? {} };
}
