import type { Ref, Resource } from '../resources';
import type { ServiceProcess } from './model';
import { processProvider } from './provider';

export interface ServiceOptions {
  readonly command: readonly string[];
  /** Working directory; defaults to the current one. */
  readonly cwd?: string;
  /** Environment of the process; values may be references to other resources. */
  readonly env?: Readonly<Record<string, string | Ref>>;
  /** The process announces `LUQU_READY <url>` on stdout; Luqu then waits for `path` to answer 2xx. */
  readonly ready: { readonly path: string; readonly timeoutMs?: number };
}

/** A local HTTP process that Luqu starts for the session and stops afterwards. */
export function service(options: ServiceOptions): Resource<{ url: string }, ServiceProcess> {
  const config: ServiceProcess = {
    cwd: options.cwd ?? process.cwd(),
    command: options.command,
    ready: { path: options.ready.path, timeoutMs: options.ready.timeoutMs ?? 30_000 },
  };
  return { kind: 'process', provider: processProvider, config, inputs: options.env ?? {} };
}
