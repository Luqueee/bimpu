import { select, withSession } from '@luqu/runtime';
import type { Capabilities, Environment } from '@luqu/runtime';
import { Data, Effect, Exit, Result, Scope } from 'effect';
import type { SessionOutputs } from './bindings';
import type { Bindings, Host, Names, Scope as PublicScope } from './bindings';
import { runIntrospection } from './introspect';
import type { IntrospectOptions, IntrospectResult } from './introspect';
import type { SchemaSource } from '@luqu/runtime';

export interface Acquired {
  readonly outputs: SessionOutputs;
  release(): Promise<void>;
}

class SessionError extends Data.TaggedError('SessionError')<{ readonly cause: unknown }> {}

const attempt = <A>(operation: () => Promise<A>) =>
  Effect.tryPromise({ try: operation, catch: (cause) => new SessionError({ cause }) });

async function run<A>(program: Effect.Effect<A, SessionError>, signal?: AbortSignal): Promise<A> {
  const result = await Effect.runPromise(Effect.result(program), signal ? { signal } : undefined);
  if (Result.isFailure(result)) throw result.failure.cause;
  return result.success;
}

async function runUnknown<A>(program: Effect.Effect<A, unknown>, signal?: AbortSignal): Promise<A> {
  const result = await Effect.runPromise(Effect.result(program), signal ? { signal } : undefined);
  if (Result.isFailure(result)) throw result.failure;
  return result.success;
}

function deferred<T>() {
  const settle = { resolve: (_value: T) => {}, reject: (_error: unknown) => {} };
  const promise = new Promise<T>((resolve, reject) => {
    settle.resolve = resolve;
    settle.reject = reject;
  });
  return {
    promise,
    resolve: (value: T) => settle.resolve(value),
    reject: (error: unknown) => settle.reject(error),
  };
}

/** Uses the outputs of resources that a host process acquired; nothing is started or released. */
export function attach(
  environment: Environment,
  roots: readonly string[],
  outputs: SessionOutputs,
): Acquired {
  const needed = Object.keys(select(environment, roots));
  const missing = needed.filter((name) => !Object.hasOwn(outputs, name));
  if (missing.length > 0)
    throw new Error(`The host did not acquire: ${missing.join(', ')}; add them to its names`);
  return {
    outputs: Object.fromEntries(Object.entries(outputs).filter(([name]) => needed.includes(name))),
    release: async () => {},
  };
}

/** Holds a session open until `release`, so a scope can outlive a callback. */
export async function acquire(
  environment: Environment,
  roots: readonly string[],
  options: { readonly capabilities: Capabilities; readonly signal?: AbortSignal },
): Promise<Acquired> {
  const wanted = select(environment, roots);
  if (Object.keys(wanted).length === 0) return { outputs: {}, release: async () => {} };
  return runAcquire(wanted, options);
}

async function runAcquire(
  wanted: Environment,
  options: { readonly capabilities: Capabilities; readonly signal?: AbortSignal },
): Promise<Acquired> {
  const ready = deferred<SessionOutputs>();
  const held = deferred<void>();
  let releaseError: unknown;
  let releaseFailed = false;
  const program = Effect.gen(function* () {
    const scope = yield* Scope.make();
    const finished = withSession(
      wanted,
      async (session) => {
        ready.resolve(session.outputs);
        await held.promise;
      },
      { capabilities: options.capabilities, ...(options.signal ? { signal: options.signal } : {}) },
    );
    finished.catch(ready.reject);
    yield* Scope.addFinalizer(
      scope,
      attempt(async () => {
        held.resolve(undefined);
        await finished;
      }).pipe(
        Effect.catch((error) =>
          Effect.sync(() => {
            releaseFailed = true;
            releaseError = error.cause;
          }),
        ),
      ),
    );
    const outputs = yield* attempt(() => ready.promise).pipe(
      Effect.onExit((exit) => (Exit.isFailure(exit) ? Scope.close(scope, Exit.void) : Effect.void)),
    );
    let closed: Promise<void> | undefined;
    return {
      outputs,
      release: () =>
        (closed ??= (async () => {
          await Effect.runPromise(Scope.close(scope, Exit.void));
          if (releaseFailed) throw releaseError;
        })()),
    };
  });
  return run(program, options.signal);
}

interface Attachable<B extends Bindings> {
  scope(
    kind: 'session',
    names: readonly Names<B>[],
    options: { readonly outputs: SessionOutputs },
  ): Promise<PublicScope<B, Names<B>>>;
}

export async function openScopes<B extends Bindings>(
  lq: Attachable<B>,
  outputs: () => SessionOutputs | undefined,
  names: readonly Names<B>[],
) {
  const sessionResult = await Effect.runPromise(
    Effect.result(
      Effect.tryPromise({
        try: () => {
          const current = outputs();
          if (!current)
            throw new Error('Run these tests with `luqu test`: it acquires the project resources');
          return lq.scope('session', names, { outputs: current });
        },
        catch: (error) => error,
      }),
    ),
  );
  if (Result.isFailure(sessionResult)) throw sessionResult.failure;
  const session = sessionResult.success;
  const result = await Effect.runPromise(
    Effect.result(
      Effect.tryPromise({
        try: () => session.scope('suite', names),
        catch: (error) => error,
      }).pipe(
        Effect.onError(() =>
          Effect.asVoid(
            Effect.result(
              Effect.tryPromise({ try: () => session.close(), catch: (error) => error }),
            ),
          ),
        ),
      ),
    ),
  );
  if (Result.isFailure(result)) throw result.failure;
  return { session, suite: result.success };
}

export async function introspectWithHost(
  source: SchemaSource,
  target: { readonly name: string } & IntrospectOptions,
  open: () => Promise<Host>,
): Promise<IntrospectResult> {
  let cleanupError: unknown;
  let cleanupFailed = false;
  const program = Effect.scoped(
    Effect.gen(function* () {
      const host = yield* Effect.acquireRelease(
        Effect.tryPromise({ try: open, catch: (error) => error }),
        (owned) =>
          Effect.tryPromise({ try: () => owned.close(), catch: (error) => error }).pipe(
            Effect.catch((error) =>
              Effect.sync(() => {
                cleanupFailed = true;
                cleanupError = error;
              }),
            ),
          ),
      );
      return yield* Effect.uninterruptible(
        Effect.tryPromise({
          try: () => runIntrospection(source, host.outputs[target.name] ?? {}, target),
          catch: (error) => error,
        }),
      );
    }),
  );
  const result = await Effect.runPromise(
    Effect.result(program),
    target.signal ? { signal: target.signal } : undefined,
  );
  if (cleanupFailed) {
    if (Result.isFailure(result)) throw new SuppressedError(cleanupError, result.failure);
    throw cleanupError;
  }
  if (Result.isFailure(result)) throw result.failure;
  return result.success;
}

export async function startScopes<
  T extends { readonly all: Map<string, unknown>; close(): Promise<void> },
>(
  names: readonly string[],
  open: () => Promise<T>,
  nested: (session: T, names: readonly string[]) => Effect.Effect<T, unknown>,
  signal?: AbortSignal,
): Promise<AsyncDisposable> {
  let releaseError: unknown;
  let releaseFailed = false;
  const program = Effect.gen(function* () {
    const lifetime = yield* Scope.make();
    return yield* Effect.gen(function* () {
      const session = yield* Scope.provide(
        Effect.acquireRelease(Effect.tryPromise({ try: open, catch: (error) => error }), (owned) =>
          Effect.tryPromise({ try: () => owned.close(), catch: (error) => error }).pipe(
            Effect.catch((error) =>
              Effect.sync(() => {
                releaseFailed = true;
                releaseError = error;
              }),
            ),
          ),
        ),
        lifetime,
      );
      const test = yield* nested(session, names);
      const values = names
        .filter((name) => test.all.has(name))
        .map((name): [string, unknown] => [name, test.all.get(name)]);
      let closed: Promise<void> | undefined;
      return Object.assign(Object.fromEntries(values), {
        [Symbol.asyncDispose]: () =>
          (closed ??= (async () => {
            await Effect.runPromise(Scope.close(lifetime, Exit.void));
            if (releaseFailed) throw releaseError;
          })()),
      });
    }).pipe(
      Effect.onExit((exit) =>
        Exit.isFailure(exit) ? Scope.close(lifetime, Exit.void) : Effect.void,
      ),
    );
  });
  return runUnknown(program, signal);
}
