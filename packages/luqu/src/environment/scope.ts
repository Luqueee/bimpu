import { Data, Effect, Exit, Result, Scope } from 'effect';
import { acquire, attach } from './session';
import { closure, environment, rank } from './state';
import type { State, ValueEntry } from './state';
import type { Environment } from '@luqu/runtime';
import type { ScopeKind, StartOptions } from './bindings';

type Values = Map<string, unknown>;

/** The untyped half of a scope; `luqu.ts` gives it its public type. */
export interface Open {
  readonly kind: ScopeKind;
  readonly state: State;
  readonly all: Values;
  readonly names: readonly string[];
  readonly children: Set<Open>;
  close(): Promise<void>;
}

class OperationError extends Data.TaggedError('OperationError')<{ readonly cause: unknown }> {}

const attempt = <A>(operation: () => Promise<A>) =>
  Effect.tryPromise({ try: operation, catch: (cause) => new OperationError({ cause }) });

async function run<A>(program: Effect.Effect<A, OperationError>, signal?: AbortSignal): Promise<A> {
  const result = await Effect.runPromise(Effect.result(program), signal ? { signal } : undefined);
  if (Result.isFailure(result)) throw result.failure.cause;
  return result.success;
}

async function disposeOf(value: unknown): Promise<void> {
  if (typeof value !== 'object' || value === null) return;
  for (const key of [Symbol.asyncDispose, Symbol.dispose]) {
    if (!(key in value)) continue;
    const method: unknown = Reflect.get(value, key);
    if (typeof method === 'function') await Reflect.apply(method, value, []);
    return;
  }
}

interface Lifetime {
  readonly scope: Scope.Closeable;
  readonly errors: unknown[];
}

function own<A>(
  lifetime: Lifetime,
  acquireValue: Effect.Effect<A, OperationError>,
  release: (value: A) => Promise<void>,
) {
  return Scope.provide(
    Effect.acquireRelease(acquireValue, (value) =>
      attempt(() => release(value)).pipe(
        Effect.catch((error) =>
          Effect.sync(() => {
            lifetime.errors.push(error.cause);
          }),
        ),
      ),
    ),
    lifetime.scope,
  );
}

function closeLifetime(lifetime: Lifetime) {
  return Effect.gen(function* () {
    yield* Scope.close(lifetime.scope, Exit.void);
    if (lifetime.errors.length === 1)
      return yield* Effect.fail(new OperationError({ cause: lifetime.errors[0] }));
    if (lifetime.errors.length > 1)
      return yield* Effect.fail(
        new OperationError({
          cause: new AggregateError(lifetime.errors, 'Several cleanups failed'),
        }),
      );
    return undefined;
  });
}

function build(name: string, entry: ValueEntry, all: Values, lifetime: Lifetime) {
  return Effect.gen(function* () {
    const needs: Record<string, unknown> = {};
    for (const need of entry.needs) {
      if (!all.has(need))
        return yield* Effect.fail(
          new OperationError({
            cause: new Error(
              `Binding "${name}" needs "${need}", which is not open in this scope or an enclosing one`,
            ),
          }),
        );
      needs[need] = all.get(need);
    }
    const value = yield* own(
      lifetime,
      attempt(async () => entry.build(Object.freeze(needs))),
      disposeOf,
    );
    all.set(name, value);
    return undefined;
  });
}

interface Parts {
  readonly kind: ScopeKind;
  readonly state: State;
  readonly all: Values;
  readonly names: readonly string[];
  readonly lifetime: Lifetime;
  readonly parent?: Open;
}

function assemble(parts: Parts): Open {
  const children = new Set<Open>();
  let closed: Promise<void> | undefined;
  const open: Open = {
    kind: parts.kind,
    state: parts.state,
    all: parts.all,
    names: parts.names,
    children,
    close() {
      closed ??= run(
        Effect.gen(function* () {
          parts.parent?.children.delete(open);
          for (const child of children) {
            const result = yield* Effect.result(attempt(() => child.close()));
            if (Result.isFailure(result)) parts.lifetime.errors.push(result.failure.cause);
          }
          yield* closeLifetime(parts.lifetime);
        }),
      );
      return closed;
    },
  };
  parts.parent?.children.add(open);
  return open;
}

function fill(parts: Parts, values: readonly string[]) {
  return Effect.gen(function* () {
    for (const name of values) {
      const entry = parts.state.entries.get(name);
      if (entry?.kind === 'value' && rank[entry.scope] === rank[parts.kind])
        yield* build(name, entry, parts.all, parts.lifetime);
    }
    return assemble(parts);
  });
}

function withClients(
  state: State,
  resources: Environment,
  outputs: Readonly<Record<string, Readonly<Record<string, string>>>>,
  lifetime: Lifetime,
) {
  return Effect.gen(function* () {
    const all: Values = new Map();
    for (const [name, ownOutputs] of Object.entries(outputs)) {
      const entry = state.entries.get(name);
      const resource = resources[name];
      if (entry?.kind !== 'resource' || !entry.client || !resource) {
        all.set(name, ownOutputs);
        continue;
      }
      const clientFactory = entry.client;
      const client = yield* own(
        lifetime,
        attempt(() => clientFactory(ownOutputs, resource)),
        disposeOf,
      );
      all.set(name, { ...ownOutputs, client });
    }
    return all;
  });
}

/** The session scope: acquires the resources the names need and builds the session values. */
export async function openSession(
  state: State,
  names: readonly string[],
  options: StartOptions,
): Promise<Open> {
  const program = Effect.gen(function* () {
    const lifetime: Lifetime = { scope: yield* Scope.make(), errors: [] };
    return yield* Effect.gen(function* () {
      const { needed, resources } = yield* Effect.try({
        try: () => ({ needed: closure(state, names), resources: environment(state) }),
        catch: (cause) => new OperationError({ cause }),
      });
      const acquired = yield* own(
        lifetime,
        attempt(async () =>
          options.outputs
            ? attach(resources, needed.resources, options.outputs)
            : acquire(resources, needed.resources, {
                capabilities: state.capabilities,
                ...(options.signal ? { signal: options.signal } : {}),
              }),
        ),
        (value) => value.release(),
      );
      const all = yield* withClients(state, resources, acquired.outputs, lifetime);
      return yield* fill({ kind: 'session', state, all, names, lifetime }, needed.values);
    }).pipe(
      Effect.onExit((exit) =>
        Exit.isFailure(exit) ? Effect.asVoid(Effect.result(closeLifetime(lifetime))) : Effect.void,
      ),
    );
  });
  return run(program, options.signal);
}

/** A suite or test scope inside `parent`: builds only the values of its own kind. */
export async function openChild(
  parent: Open,
  kind: 'suite' | 'test',
  names: readonly string[],
): Promise<Open> {
  if (rank[kind] <= rank[parent.kind])
    throw new Error(`A ${kind} scope cannot be opened inside a ${parent.kind} scope`);
  const needed = closure(parent.state, names);
  for (const name of needed.resources)
    if (!parent.all.has(name))
      throw new Error(
        `Resource "${name}" was not acquired by the session scope; add it to its names`,
      );
  for (const name of needed.values) {
    const entry = parent.state.entries.get(name);
    if (entry?.kind === 'value' && rank[entry.scope] < rank[kind] && !parent.all.has(name))
      throw new Error(
        `Binding "${name}" (${entry.scope}) was not opened by an enclosing scope; add it to its names`,
      );
  }
  return run(
    Effect.gen(function* () {
      const lifetime: Lifetime = { scope: yield* Scope.make(), errors: [] };
      return yield* fill(
        { kind, state: parent.state, all: new Map(parent.all), names, lifetime, parent },
        needed.values,
      ).pipe(
        Effect.onExit((exit) =>
          Exit.isFailure(exit)
            ? Effect.asVoid(Effect.result(closeLifetime(lifetime)))
            : Effect.void,
        ),
      );
    }),
  );
}
