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

async function disposeOf(value: unknown): Promise<void> {
  if (typeof value !== 'object' || value === null) return;
  for (const key of [Symbol.asyncDispose, Symbol.dispose]) {
    if (!(key in value)) continue;
    const method: unknown = Reflect.get(value, key);
    if (typeof method === 'function') await Reflect.apply(method, value, []);
    return;
  }
}

async function build(
  name: string,
  entry: ValueEntry,
  all: Values,
  cleanups: (() => Promise<void>)[],
): Promise<void> {
  const needs: Record<string, unknown> = {};
  for (const need of entry.needs) {
    if (!all.has(need))
      throw new Error(
        `Binding "${name}" needs "${need}", which is not open in this scope or an enclosing one`,
      );
    needs[need] = all.get(need);
  }
  const value: unknown = await entry.build(Object.freeze(needs));
  all.set(name, value);
  cleanups.push(() => disposeOf(value));
}

async function runCleanups(cleanups: (() => Promise<void>)[]): Promise<void> {
  const errors: unknown[] = [];
  for (const cleanup of cleanups.toReversed()) {
    try {
      await cleanup();
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length === 1) throw errors[0];
  if (errors.length > 1) throw new AggregateError(errors, 'Several cleanups failed');
}

interface Parts {
  readonly kind: ScopeKind;
  readonly state: State;
  readonly all: Values;
  readonly names: readonly string[];
  readonly cleanups: (() => Promise<void>)[];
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
      closed ??= (async () => {
        const inner = [...children].toReversed().map((child) => () => child.close());
        parts.parent?.children.delete(open);
        await runCleanups([...parts.cleanups, ...inner]);
      })();
      return closed;
    },
  };
  parts.parent?.children.add(open);
  return open;
}

async function fill(parts: Parts, values: readonly string[]): Promise<Open> {
  try {
    for (const name of values) {
      const entry = parts.state.entries.get(name);
      if (entry?.kind !== 'value') continue;
      if (rank[entry.scope] === rank[parts.kind])
        await build(name, entry, parts.all, parts.cleanups);
    }
    return assemble(parts);
  } catch (error) {
    await runCleanups(parts.cleanups).catch(() => {});
    throw error;
  }
}

/**
 * What the test receives for each resource: its outputs, plus a client when the binding has one.
 * Clients are disposed with the session, before the resources are released.
 */
async function withClients(
  state: State,
  resources: Environment,
  outputs: Readonly<Record<string, Readonly<Record<string, string>>>>,
  cleanups: (() => Promise<void>)[],
): Promise<Values> {
  const all: Values = new Map();
  for (const [name, own] of Object.entries(outputs)) {
    const entry = state.entries.get(name);
    const resource = resources[name];
    if (entry?.kind !== 'resource' || !entry.client || !resource) {
      all.set(name, own);
      continue;
    }
    const client = await entry.client(own, resource);
    cleanups.push(() => disposeOf(client));
    all.set(name, { ...own, client });
  }
  return all;
}

/** The session scope: acquires the resources the names need and builds the session values. */
export async function openSession(
  state: State,
  names: readonly string[],
  options: StartOptions,
): Promise<Open> {
  const needed = closure(state, names);
  const resources = environment(state);
  const acquired = options.outputs
    ? attach(resources, needed.resources, options.outputs)
    : await acquire(resources, needed.resources, {
        capabilities: state.capabilities,
        ...(options.signal ? { signal: options.signal } : {}),
      });
  const cleanups = [() => acquired.release()];
  let all: Values;
  try {
    all = await withClients(state, resources, acquired.outputs, cleanups);
  } catch (error) {
    await runCleanups(cleanups).catch(() => {});
    throw error;
  }
  return fill({ kind: 'session', state, all, names, cleanups }, needed.values);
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
  return fill(
    { kind, state: parent.state, all: new Map(parent.all), names, cleanups: [], parent },
    needed.values,
  );
}
