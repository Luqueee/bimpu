import { Effect, Schedule } from 'effect';
import type { OwnedChild } from './child';
import type { ServiceProcess } from './model';

function baseUrl(marker: string): string {
  if (!/^http:\/\/127\.0\.0\.1:[0-9]+\/?$/.test(marker))
    throw new Error(`Invalid LUQU_READY URL: ${marker}`);
  const url = new URL(marker);
  if (!url.port || Number(url.port) === 0) throw new Error(`Invalid LUQU_READY port: ${marker}`);
  return url.origin;
}

function checkHealth(url: URL) {
  const check = Effect.tryPromise({
    try: async (signal) => {
      try {
        const response = await fetch(url, { signal, redirect: 'manual' });
        await response.body?.cancel();
        return response.ok;
      } catch (error) {
        if (signal.aborted) throw error;
        return false;
      }
    },
    catch: (error) => error,
  });
  return check.pipe(Effect.repeat({ schedule: Schedule.spaced(50), until: (ready) => ready }));
}

export function waitForReady(child: OwnedChild, service: ServiceProcess) {
  const stopped = Effect.promise(() => child.stopped).pipe(
    Effect.flatMap((error) => Effect.fail(error)),
  );
  return Effect.gen(function* () {
    const marker = yield* Effect.promise(() => child.marker);
    const base = yield* Effect.try({ try: () => baseUrl(marker), catch: (error) => error });
    if (!service.ready.path.startsWith('/') || service.ready.path.startsWith('//'))
      return yield* Effect.fail(new Error('Readiness path must be a local absolute path'));
    const url = new URL(service.ready.path, base);
    if (url.origin !== base) return yield* Effect.fail(new Error('Readiness path must be local'));
    yield* checkHealth(url);
    return base;
  }).pipe(
    Effect.raceFirst(stopped),
    Effect.timeoutOrElse({
      duration: service.ready.timeoutMs,
      orElse: () =>
        Effect.fail(new DOMException('The operation was aborted due to timeout', 'TimeoutError')),
    }),
  );
}
