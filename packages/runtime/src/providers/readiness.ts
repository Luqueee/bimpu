import { connect } from 'node:net';
import { Data, Effect, Schedule } from 'effect';

/** One attempt that reports success or a short, secret-free reason it is not ready yet. */
export type Attempt = () => Promise<true | string>;

export interface WaitOptions {
  readonly what: string;
  readonly timeoutMs: number;
  readonly intervalMs?: number;
}

class NotReady extends Data.TaggedError('NotReady')<{ readonly reason: string }> {}

/** Retries `attempt` until it succeeds, the deadline passes or the signal aborts. */
export function waitUntil(attempt: Attempt, options: WaitOptions) {
  let last = 'no attempt finished';
  return Effect.gen(function* () {
    const result = yield* Effect.tryPromise({ try: attempt, catch: (error) => error });
    if (result === true) return;
    last = result;
    yield* Effect.fail(new NotReady({ reason: result }));
  }).pipe(
    Effect.retry({
      schedule: Schedule.spaced(options.intervalMs ?? 250),
      while: (error) => error instanceof NotReady,
    }),
    Effect.timeoutOrElse({
      duration: options.timeoutMs,
      orElse: () =>
        Effect.fail(
          new Error(`${options.what} was not ready within ${options.timeoutMs} ms (last: ${last})`),
        ),
    }),
  );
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
