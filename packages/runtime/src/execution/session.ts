import { randomUUID } from 'node:crypto';
import { plan } from '../graph';
import { refTarget } from '../resources';
import type { Capabilities, Environment, Lease, Resource } from '../resources';
import { ResourceError } from './errors';
import type { Session, SessionOptions } from './model';

type Outputs = Record<string, string>;
type Acquired = { id: string; resource: Resource; lease: Lease<Outputs> };

function resolvedInputs(state: State, resource: Resource): Outputs {
  const inputs: Outputs = {};
  for (const [key, value] of Object.entries(resource.inputs)) {
    if (typeof value === 'string') inputs[key] = value;
    else {
      const id = refTarget(value, state.ids, state.environment);
      const output = id === undefined ? undefined : state.outputs[id]?.[value.output];
      if (output === undefined) throw new Error('Referenced resource output is missing');
      inputs[key] = output;
    }
  }
  return inputs;
}

async function race<T>(promises: readonly Promise<T>[], signal: AbortSignal): Promise<T> {
  const listener = new AbortController();
  const cancelled = new Promise<never>((_, reject) => {
    if (signal.aborted) reject(signal.reason);
    else
      signal.addEventListener('abort', () => reject(signal.reason), {
        once: true,
        signal: listener.signal,
      });
  });
  try {
    return await Promise.race([...promises, cancelled]);
  } finally {
    listener.abort();
  }
}

async function release(acquired: Acquired[], signal: AbortSignal): Promise<ResourceError[]> {
  const errors: ResourceError[] = [];
  while (acquired.length) {
    const item = acquired.pop();
    if (!item) break;
    if (item.resource.provider.ownership === 'borrowed') continue;
    try {
      await item.lease.release(signal);
    } catch (cause) {
      errors.push(new ResourceError(item.id, 'release', cause));
    }
  }
  return errors;
}

interface State {
  readonly environment: Environment;
  readonly ids: Map<object, string>;
  readonly outputs: Record<string, Outputs>;
  readonly acquired: Acquired[];
  readonly failures: Promise<never>[];
  readonly id: string;
  readonly controller: AbortController;
  readonly cleanupTimeoutMs: number;
  readonly capabilities: Capabilities;
  closing: boolean;
  readonly signal: AbortSignal;
}

async function acquire(id: string, state: State): Promise<void> {
  const resource = state.environment[id];
  if (!resource) throw new Error(`Unknown resource ${id}`);
  let lease: Lease<Outputs>;
  try {
    lease = await resource.provider.acquire(resource.config, resolvedInputs(state, resource), {
      id,
      session: state.id,
      signal: state.signal,
      capabilities: state.capabilities,
    });
  } catch (cause) {
    throw new ResourceError(id, 'acquire', cause);
  }
  state.acquired.push({ id, resource, lease });
  if (lease.failed)
    state.failures.push(
      lease.failed.catch((cause: unknown) => {
        const error = new ResourceError(id, 'ready', cause);
        if (!state.closing) state.controller.abort(error);
        throw error;
      }),
    );
  try {
    await race([lease.ready(state.signal), ...state.failures], state.signal);
  } catch (cause) {
    if (cause instanceof ResourceError) throw cause;
    throw new ResourceError(id, 'ready', cause);
  }
  state.outputs[id] = lease.outputs;
}

interface LevelState {
  readonly level: readonly string[];
  readonly session: State;
  next: number;
  failed: boolean;
  failure: unknown;
}

async function acquireNext(id: string, level: LevelState): Promise<void> {
  try {
    await acquire(id, level.session);
  } catch (error) {
    if (level.failed) return;
    level.failure = error;
    level.failed = true;
    level.session.controller.abort(error);
  }
}

async function worker(level: LevelState): Promise<void> {
  while (!level.failed && level.next < level.level.length) {
    if (level.session.signal.aborted) {
      level.failure = level.session.signal.reason;
      level.failed = true;
      return;
    }
    const id = level.level[level.next++];
    if (id === undefined) return;
    await acquireNext(id, level);
  }
}

async function acquireLevel(
  ids: readonly string[],
  session: State,
  concurrency: number,
): Promise<void> {
  const level: LevelState = { level: ids, session, next: 0, failed: false, failure: undefined };
  await Promise.all(Array.from({ length: Math.min(concurrency, ids.length) }, () => worker(level)));
  if (level.failed) throw level.failure;
}

async function run<T>(
  state: State,
  use: (session: Session) => Promise<T>,
  levels: readonly (readonly string[])[],
  concurrency: number,
): Promise<T> {
  let result: { value: T } | undefined;
  let failure: unknown;
  let failed = false;
  try {
    state.signal.throwIfAborted();
    for (const level of levels) await acquireLevel(level, state, concurrency);
    state.signal.throwIfAborted();
    result = {
      value: await race(
        [
          Promise.resolve().then(() => use({ id: state.id, outputs: state.outputs })),
          ...state.failures,
        ],
        state.signal,
      ),
    };
  } catch (error) {
    failed = true;
    failure = error;
  }
  state.closing = true;
  // A fresh signal: the session signal is already aborted after a failure or cancellation.
  const cleanup = await release(state.acquired, AbortSignal.timeout(state.cleanupTimeoutMs));
  state.controller.abort();
  if (failed) {
    if (failure instanceof ResourceError) {
      failure.cleanup.push(...cleanup);
      throw failure;
    }
    if (cleanup.length)
      throw new AggregateError([failure, ...cleanup], 'Session failed and cleanup failed');
    throw failure;
  }
  if (cleanup.length) {
    const first = cleanup.shift();
    if (first) {
      first.cleanup.push(...cleanup);
      throw first;
    }
  }
  if (!result) throw new Error('Session did not produce a result');
  return result.value;
}

/**
 * Starts an environment, runs `use` while it is ready, and releases everything afterwards.
 *
 * Resources start in dependency order, in parallel inside a level. Whatever happens to `use`
 * (it returns, throws, a resource dies, the signal aborts) resources are released in reverse
 * order, within the `cleanupTimeoutMs` deadline.
 *
 * @param environment - Resources by name.
 * @param use - Work to run against the ready environment.
 * @param options - Cancellation, concurrency, capabilities and the release deadline.
 * @returns What `use` returned.
 * @throws `ResourceError` when a resource fails to start, become ready or release, or dies
 * while `use` runs. Its `cause` is the provider's error, verbatim: providers must not put secrets in it.
 * @throws `CycleError` when the environment has a dependency loop.
 * @example
 * ```ts
 * const url = await withSession({ db: postgres() }, async (s) => s.outputs.db?.url, {
 *   capabilities: { containers: docker() },
 * });
 * ```
 */
export async function withSession<T>(
  environment: Environment,
  use: (session: Session) => Promise<T>,
  options: SessionOptions = {},
): Promise<T> {
  const levels = plan(environment);
  const concurrency = options.concurrency ?? 4;
  if (!Number.isInteger(concurrency) || concurrency < 1)
    throw new RangeError('Concurrency must be a positive integer');
  const controller = new AbortController();
  const signal = options.signal
    ? AbortSignal.any([controller.signal, options.signal])
    : controller.signal;
  const state: State = {
    environment,
    ids: new Map<object, string>(
      Object.entries(environment).map(([id, resource]) => [resource, id]),
    ),
    outputs: {},
    acquired: [],
    failures: [],
    id: randomUUID(),
    signal,
    controller,
    cleanupTimeoutMs: options.cleanupTimeoutMs ?? 30_000,
    capabilities: options.capabilities ?? {},
    closing: false,
  };
  return run(state, use, levels, concurrency);
}
