import { select, withSession } from '@luqu/runtime';
import type { Capabilities, Environment } from '@luqu/runtime';
import type { SessionOutputs } from './bindings';

export interface Acquired {
  readonly outputs: SessionOutputs;
  release(): Promise<void>;
}

interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
  readonly reject: (error: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  const settle = { resolve: (_value: T) => {}, reject: (_error: unknown) => {} };
  const promise = new Promise<T>((resolve, reject) => {
    settle.resolve = resolve;
    settle.reject = reject;
  });
  return {
    promise,
    resolve: (value) => settle.resolve(value),
    reject: (error) => settle.reject(error),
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
  const ready = deferred<Acquired['outputs']>();
  const held = deferred<void>();
  const finished = withSession(
    wanted,
    async (session) => {
      ready.resolve(session.outputs);
      await held.promise;
    },
    { capabilities: options.capabilities, ...(options.signal ? { signal: options.signal } : {}) },
  );
  // A failure before the session was handed out rejects `acquire`; a later one surfaces on release.
  finished.catch(ready.reject);
  const outputs = await ready.promise;
  return {
    outputs,
    async release() {
      held.resolve();
      await finished;
    },
  };
}
