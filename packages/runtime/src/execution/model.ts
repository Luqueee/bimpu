export interface Session {
  readonly id: string;
  readonly outputs: Readonly<Record<string, Record<string, string>>>;
}

export interface SessionOptions {
  readonly signal?: AbortSignal;
  readonly concurrency?: number;
  /** Deadline for releasing resources, independent of failure or cancellation; default 30 000. */
  readonly cleanupTimeoutMs?: number;
}
