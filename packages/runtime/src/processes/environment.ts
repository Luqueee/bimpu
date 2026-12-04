import { Effect, Result } from 'effect';
import { spawnService, stopService, type OwnedChild } from './child';
import type { ServiceProcess } from './model';
import { orderServices } from './order';
import { untilAborted, waitForReady } from './readiness';

function runUse<T>(
  use: (urls: Readonly<Record<string, string>>) => Promise<T>,
  urls: Readonly<Record<string, string>>,
  children: readonly OwnedChild[],
  signal?: AbortSignal,
): Promise<T> {
  if (signal?.aborted) return Promise.reject(signal.reason);
  const stopped = children.map((child) =>
    child.stopped.then((error) => {
      throw error;
    }),
  );
  const result = Promise.race([Promise.resolve().then(() => use(urls)), ...stopped]);
  return signal ? untilAborted(result, signal) : result;
}

function serviceStopped(child: OwnedChild): Promise<never> {
  return child.stopped.then((error) => {
    throw error;
  });
}

function environmentProgram<TResult>(
  services: Readonly<Record<string, ServiceProcess>>,
  use: (urls: Readonly<Record<string, string>>) => Promise<TResult>,
  signal: AbortSignal | undefined,
  cleanupErrors: unknown[],
) {
  return Effect.gen(function* () {
    const order = yield* Effect.try({
      try: () => orderServices(services),
      catch: (error) => error,
    });
    const urls: Record<string, string> = {};
    Object.setPrototypeOf(urls, null);
    const children: OwnedChild[] = [];
    for (const [name, service] of order) {
      if (signal?.aborted) yield* Effect.fail(signal.reason);
      const child = yield* Effect.acquireRelease(
        Effect.try({ try: () => spawnService(service, urls), catch: (error) => error }),
        (owned) =>
          Effect.promise(async () => {
            try {
              await stopService(owned);
            } catch (error) {
              cleanupErrors.push(error);
            }
          }),
      );
      children.push(child);
      urls[name] = yield* Effect.tryPromise({
        try: () =>
          Promise.race([waitForReady(child, service, signal), ...children.map(serviceStopped)]),
        catch: (cause) =>
          new Error(
            `Service ${name} did not reach readiness: ${cause instanceof Error ? cause.message : String(cause)}`,
            { cause },
          ),
      });
    }
    return yield* Effect.tryPromise({
      try: () => runUse(use, urls, children, signal),
      catch: (error) => error,
    });
  });
}

/** Run work once all owned services are ready, then release them in reverse startup order. */
export async function withEnvironment<TResult>(
  services: Readonly<Record<string, ServiceProcess>>,
  use: (urls: Readonly<Record<string, string>>) => Promise<TResult>,
  signal?: AbortSignal,
): Promise<TResult> {
  const cleanupErrors: unknown[] = [];
  const result = await Effect.runPromise(
    Effect.result(Effect.scoped(environmentProgram(services, use, signal, cleanupErrors))),
  );
  if (Result.isFailure(result)) {
    if (cleanupErrors.length)
      throw new AggregateError(
        [result.failure, ...cleanupErrors],
        'Environment failed and cleanup failed',
      );
    throw result.failure;
  }
  if (cleanupErrors.length) throw new AggregateError(cleanupErrors, 'Environment cleanup failed');
  return result.success;
}
