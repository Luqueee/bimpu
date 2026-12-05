import type { HttpClient } from '@luqu/http';
import type { HttpContract } from '@luqu/contracts';
import type { ContainerPlugin, Resource } from '@luqu/runtime';
import { openChild, openSession } from './scope';
import { acquire } from './session';
import type { Open } from './scope';
import { closure, environment, isResource, rank } from './state';
import type { Entry, ResourceEntry, State } from './state';
import type {
  Bindings,
  ClientBinding,
  Handles,
  Host,
  Names,
  OutputsOf,
  ResourceBinding,
  ScopeKind,
  Selected,
  StartOptions,
  ValueBinding,
  ValueOptions,
  Values,
  Scope,
} from './bindings';
import type { Luqu } from './model';
import { runIntrospection } from './introspect';
import type { IntrospectOptions, IntrospectResult } from './introspect';
import { createTest } from './runner';
import type { LuquTest, Runner } from './runner';

function invoke(fn: unknown, argument: unknown): unknown {
  if (typeof fn !== 'function') throw new TypeError('Expected a function');
  const result: unknown = Reflect.apply(fn, undefined, [argument]);
  return result;
}

/** The untyped scope object; `Root` gives it its public type through overloads. */
function plain(open: Open): object {
  const values: Record<string, unknown> = {};
  for (const name of open.names) if (open.all.has(name)) values[name] = open.all.get(name);
  return {
    kind: open.kind,
    values: Object.freeze(values),
    scope: async (kind: 'suite' | 'test', names: readonly string[]) =>
      plain(await openChild(open, kind, names)),
    close: () => open.close(),
    [Symbol.asyncDispose]: () => open.close(),
  };
}

function fromDefinition(definition: unknown, contract?: HttpContract): Entry {
  const client = contract
    ? async (outputs: Readonly<Record<string, string>>) => {
        if (outputs.url === undefined)
          throw new TypeError('A resource with a contract needs a url');
        // Loaded here so that importing `luqu` does not load the HTTP adapter.
        const { createHttpClient } = await import('@luqu/http');
        return createHttpClient({ baseUrl: outputs.url, contract });
      }
    : undefined;
  const build =
    typeof definition === 'function'
      ? (handles: unknown) => invoke(definition, handles)
      : () => definition;
  return { kind: 'resource', build, ...(client ? { client } : {}) };
}

/** A redefined resource keeps the client its binding was declared with. */
function keepClient(entry: ResourceEntry): Pick<ResourceEntry, 'client'> {
  return entry.client ? { client: entry.client } : {};
}

function check(state: State, name: string, scope: ScopeKind, needs: readonly string[]): void {
  if (state.entries.has(name))
    throw new Error(`Binding "${name}" already exists in this scope; redefine it with with()`);
  for (const need of needs) {
    const entry = state.entries.get(need);
    if (!entry) throw new Error(`Binding "${name}" needs "${need}", which is not bound before it`);
    if (entry.kind === 'value' && rank[entry.scope] > rank[scope])
      throw new Error(
        `Binding "${name}" (${scope}) cannot need "${need}" (${entry.scope}): it lives shorter`,
      );
  }
}

class Root<B extends Bindings> implements Luqu<B> {
  readonly #state: State;

  constructor(state: State) {
    this.#state = state;
  }

  use(plugin: ContainerPlugin): Root<B> {
    const { capabilities } = this.#state;
    if (Object.hasOwn(capabilities, plugin.capability))
      throw new Error(`Capability "${plugin.capability}" is already registered in this scope`);
    return new Root({ ...this.#state, capabilities: { ...capabilities, containers: plugin } });
  }

  bind<const Name extends string, R extends Resource>(
    name: Name,
    definition: R | ((handles: Handles<B>) => R),
  ): Root<B & { readonly [K in Name]: ResourceBinding<OutputsOf<R>> }>;
  bind<
    const Name extends string,
    R extends Resource<{ readonly url: string }>,
    C extends HttpContract,
  >(
    name: Name,
    definition: R | ((handles: Handles<B>) => R),
    options: { readonly contract: C },
  ): Root<B & { readonly [K in Name]: ClientBinding<OutputsOf<R>, HttpClient<C>> }>;
  bind(name: string, definition: unknown, options?: { readonly contract?: HttpContract }) {
    check(this.#state, name, 'session', []);
    const entries = new Map(this.#state.entries);
    entries.set(name, fromDefinition(definition, options?.contract));
    return new Root({ ...this.#state, entries });
  }

  value<
    const Name extends string,
    const S extends ScopeKind,
    const Needs extends readonly (keyof Values<B, S> & string)[],
    V,
  >(
    name: Name,
    factory: (values: Pick<Values<B, S>, Needs[number] & keyof Values<B, S>>) => V | Promise<V>,
    options: ValueOptions<S, Needs>,
  ): Root<B & { readonly [K in Name]: ValueBinding<Awaited<V>, S> }>;
  value(name: string, factory: unknown, options: ValueOptions<ScopeKind, readonly string[]>) {
    const needs = options.needs ?? [];
    check(this.#state, name, options.scope, needs);
    if (typeof factory !== 'function')
      throw new Error(`Value binding "${name}" needs a factory function`);
    const entries = new Map(this.#state.entries);
    entries.set(name, {
      kind: 'value',
      scope: options.scope,
      needs,
      build: (values) => invoke(factory, values),
    });
    return new Root({ ...this.#state, entries });
  }

  with(
    overrides: Readonly<Record<string, unknown>>,
    options: { readonly plugins?: readonly ContainerPlugin[] } = {},
  ): Root<B> {
    const entries = new Map(this.#state.entries);
    for (const [name, definition] of Object.entries(overrides)) {
      const entry = entries.get(name);
      if (!entry) throw new Error(`Cannot redefine "${name}": it is not bound`);
      if (entry.kind === 'resource') {
        if (typeof definition !== 'function' && !isResource(definition))
          throw new Error(`"${name}" is a resource: redefine it with a resource or a factory`);
        entries.set(name, { ...fromDefinition(definition), ...keepClient(entry) });
      } else {
        if (typeof definition !== 'function')
          throw new Error(`"${name}" is a value: redefine it with a factory`);
        entries.set(name, {
          ...entry,
          build: (v: Readonly<Record<string, unknown>>) => invoke(definition, v),
        });
      }
    }
    let child = new Root<B>({ ...this.#state, entries });
    for (const plugin of options.plugins ?? []) child = child.#replace(plugin);
    return child;
  }

  #replace(plugin: ContainerPlugin): Root<B> {
    return new Root({
      ...this.#state,
      capabilities: { ...this.#state.capabilities, containers: plugin },
    });
  }

  start<const N extends readonly Names<B>[]>(
    names: N,
    options?: StartOptions,
  ): Promise<Selected<B, N[number]> & AsyncDisposable>;
  async start(names: readonly string[], options: StartOptions = {}): Promise<AsyncDisposable> {
    const session = await openSession(this.#state, names, options);
    try {
      const suite = await openChild(session, 'suite', names);
      const test = await openChild(suite, 'test', names);
      const values = names
        .filter((name) => test.all.has(name))
        .map((name): [string, unknown] => [name, test.all.get(name)]);
      return Object.assign(Object.fromEntries(values), {
        [Symbol.asyncDispose]: () => session.close(),
      });
    } catch (error) {
      await session.close().catch(() => {});
      throw error;
    }
  }

  async host(
    names?: readonly Names<B>[],
    options: Pick<StartOptions, 'signal'> = {},
  ): Promise<Host> {
    const { entries, capabilities } = this.#state;
    const roots =
      names === undefined
        ? [...entries].filter(([, entry]) => entry.kind === 'resource').map(([name]) => name)
        : closure(this.#state, names).resources;
    const acquired = await acquire(environment(this.#state), roots, {
      capabilities,
      ...(options.signal ? { signal: options.signal } : {}),
    });
    let closed: Promise<void> | undefined;
    const close = () => (closed ??= acquired.release());
    return { outputs: acquired.outputs, close, [Symbol.asyncDispose]: close };
  }

  scope<const N extends readonly Names<B>[]>(
    kind: 'session',
    names: N,
    options?: StartOptions,
  ): Promise<Scope<B, N[number]>>;
  async scope(_kind: 'session', names: readonly string[], options: StartOptions = {}) {
    return plain(await openSession(this.#state, names, options));
  }

  test<O extends object>(runner: Runner<O>): LuquTest<B, O> {
    return createTest(this, runner);
  }

  async introspect(name: Names<B>, options: IntrospectOptions): Promise<IntrospectResult> {
    const source = environment(this.#state)[name]?.schema;
    if (!source) throw new Error(`"${name}" is not a resource that offers a schema`);
    await using host = await this.host([name], options.signal ? { signal: options.signal } : {});
    // awaited here: returning the promise would release the resource before the migration ends
    return await runIntrospection(source, host.outputs[name] ?? {}, { name, ...options });
  }
}

/**
 * The immutable root of a Luqu project. Start from it, add capabilities with `use`, resources with
 * `bind`, values with `value`, and run them with `start` or `scope`.
 *
 * @example
 * ```ts
 * import { luqu } from 'luqu';
 *
 * export default luqu.use(docker()).bind('db', postgres());
 * ```
 */
export const luqu: Luqu = new Root({ entries: new Map(), capabilities: {} });
