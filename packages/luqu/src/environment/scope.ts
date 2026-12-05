import { closure } from './closure';
import { acquire, attach } from './session';
import { environment, rank } from './state';
import type { State, ValueEntry } from './state';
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

/** What the test receives for a resource: its outputs, plus a client when the binding has one. */
async function withClient(
  state: State,
  name: string,
  outputs: Readonly<Record<string, string>>,
): Promise<[string, unknown]> {
  const entry = state.entries.get(name);
  return [
    name,
    entry?.kind === 'resource' && entry.client
      ? { ...outputs, client: await entry.client(outputs) }
      : outputs,
  ];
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
  let all: Values;
  try {
    all = new Map(
      await Promise.all(
        Object.entries(acquired.outputs).map(([name, outputs]) => withClient(state, name, outputs)),
      ),
    );
  } catch (error) {
    await acquired.release().catch(() => {});
    throw error;
  }
  return fill(
    { kind: 'session', state, all, names, cleanups: [() => acquired.release()] },
    needed.values,
  );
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
