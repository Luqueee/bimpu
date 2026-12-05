import { connect } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

/** One attempt that reports success or a short, secret-free reason it is not ready yet. */
export type Attempt = () => Promise<true | string>;

export interface WaitOptions {
  readonly what: string;
  readonly timeoutMs: number;
  readonly signal: AbortSignal;
  readonly intervalMs?: number;
}

/** Retries `attempt` until it succeeds, the deadline passes or the signal aborts. */
export async function waitUntil(attempt: Attempt, options: WaitOptions): Promise<void> {
  const deadline = AbortSignal.timeout(options.timeoutMs);
  let last = 'no attempt finished';
  while (!deadline.aborted) {
    options.signal.throwIfAborted();
    const result = await attempt();
    if (result === true) return;
    last = result;
    await delay(options.intervalMs ?? 250, undefined, { signal: options.signal });
  }
  throw new Error(`${options.what} was not ready within ${options.timeoutMs} ms (last: ${last})`);
}

/** Succeeds when a TCP connection to `host:port` opens within one second. */
export function tcpOpen(host: string, port: number, signal: AbortSignal): Promise<true | string> {
  return new Promise((resolve) => {
    const socket = connect({ host, port, timeout: 1000, signal });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve('connection timed out');
    });
    socket.once('error', (error: NodeJS.ErrnoException) =>
      resolve(error.code ?? 'connection failed'),
    );
  });
}
