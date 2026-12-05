import type { Capabilities } from '../resources';

export interface Session {
  readonly id: string;
  readonly outputs: Readonly<Record<string, Record<string, string>>>;
}

export interface SessionOptions {
  readonly signal?: AbortSignal;
  readonly concurrency?: number;
  /** Platform services providers may use, such as the container runtime. */
  readonly capabilities?: Capabilities;
  /** Deadline for releasing resources, independent of failure or cancellation; default 30 000. */
  readonly cleanupTimeoutMs?: number;
}
