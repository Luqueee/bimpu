import type { ContainerPlugin, DatabaseClient, DatabaseSchema, Resource } from '@luqu/runtime';
import type { HttpClient } from '@luqu/http';
import type { HttpContract } from '@luqu/contracts';
import type {
  Bindings,
  ClientBinding,
  Handles,
  NoBindings,
  OutputsOf,
  Overrides,
  ResourceBinding,
  ScopeKind,
  ValueBinding,
  ValueOptions,
  Values,
} from './bindings';
import type { Running } from './runner';

/**
 * An immutable project description: capabilities, resources and values, composed by name.
 *
 * Every method returns a new `Luqu`; nothing is mutated and importing registers nothing, so one
 * description can be extended or specialized without affecting the others. Nothing starts until
 * `Luqu.start` or `Luqu.scope` is called.
 *
 * @typeParam B - The bindings declared so far. It grows with every `bind`, which is what types
 * `start(['api'])` and the handles of the next factory.
 * @example
 * ```ts
 * const lq = luqu
 *   .use(docker())
 *   .bind('db', postgres())
 *   .bind('api', ({ db }) =>
 *     service({ command: ['./api'], env: { DATABASE_URL: ref(db, 'url') }, ready: { path: '/health' } }),
 *   );
 *
 * await using env = await lq.start(['api']);
 * ```
 */
export interface Luqu<B extends Bindings = NoBindings> extends Running<B> {
  /**
   * Registers a platform capability, such as where containers run.
   *
   * @param plugin - A capability plugin, for example `docker()` from `@luqu/containers`.
   * @returns A new `Luqu` with the capability; this one is unchanged.
   * @throws If the capability is already registered here. A child made with `Luqu.with` can replace it.
   */
  use(plugin: ContainerPlugin): Luqu<B>;
  /**
   * Declares a resource under a name.
   *
   * @param name - Unique in this scope; it is the key of the resource in `start` results and errors.
   * @param definition - The resource, or a factory that receives the handles of the resources bound
   * before it. A factory is where `ref(handle, 'output')` dependencies are written; it runs when
   * a session opens, so keep it a pure description.
   * @returns A new `Luqu` that knows the name and the resource's outputs.
   * @throws If the name is already bound; redefine it in a child with `Luqu.with`.
   * @example
   * ```ts
   * luqu.bind('db', postgres()).bind('api', ({ db }) => service({ ..., env: { DB: ref(db, 'url') } }));
   * ```
   */
  bind<const Name extends string, R extends Resource>(
    name: Name,
    definition: R | ((handles: Handles<B>) => R),
  ): Luqu<B & { readonly [K in Name]: ResourceBinding<OutputsOf<R>> }>;
  /**
   * Declares a service whose HTTP API is described by a contract: the test gets `{ url, client }`.
   *
   * @typeParam R - The resource; it must expose a `url` output, as `service` does.
   * @typeParam C - The contract, for example from `http.define`.
   * @param name - Unique in this scope.
   * @param definition - The resource, or a factory that receives the handles of earlier resources.
   * @param options - `contract`: the operations the service implements; `with` keeps it.
   * @returns A new `Luqu` whose `name` yields `{ url, client }`, the client typed by the contract.
   * @throws If the name is already bound.
   * @example
   * ```ts
   * luqu.bind('api', service({ command: ['./api'], ready: { path: '/health' } }), { contract });
   * ```
   */
  bind<
    const Name extends string,
    R extends Resource<{ readonly url: string }>,
    C extends HttpContract,
  >(
    name: Name,
    definition: R | ((handles: Handles<B>) => R),
    options: { readonly contract: C },
  ): Luqu<B & { readonly [K in Name]: ClientBinding<OutputsOf<R>, HttpClient<C>> }>;
  /**
   * Declares a database whose generated schema types the read access: the test gets `{ url, client }`.
   *
   * @typeParam S - The `schema` that `luqu introspect` generated.
   * @param name - Unique in this scope.
   * @param definition - A resource that offers a client, such as `postgres()`.
   * @param options - `schema`: the generated schema; `with` keeps it.
   * @returns A new `Luqu` whose `name` yields `{ url, client }`, a `DatabaseClient<S>` for assertions.
   * @throws If the name is already bound, or at session start if the resource offers no client.
   * @example
   * ```ts
   * luqu.bind('db', postgres(), { schema });
   * // test: await db.client.get('users', 1), db.client.find('users', { name: 'Ana' })
   * ```
   */
  bind<const Name extends string, R extends Resource, const S extends DatabaseSchema>(
    name: Name,
    definition: R | ((handles: Handles<B>) => R),
    options: { readonly schema: S },
  ): Luqu<B & { readonly [K in Name]: ClientBinding<OutputsOf<R>, DatabaseClient<S>> }>;
  /**
   * Declares a value built in the test process: a database helper, a generated client, a fake clock.
   *
   * The factory runs once per instance of its scope and receives exactly the bindings in `needs`.
   * If the value has `[Symbol.asyncDispose]` or `[Symbol.dispose]` it is disposed when its scope closes.
   *
   * @param name - Unique in this scope.
   * @param factory - Builds the value; may be async.
   * @param options - `scope` (`session`, `suite` or `test`) and `needs`.
   * @returns A new `Luqu` that knows the name, the value type and its scope.
   * @throws If the name is already bound, a need is not bound before this binding, or a need lives
   * shorter than this binding (a `suite` value cannot need a `test` value).
   * @remarks Values live in the test process. To influence a running service, pass configuration
   * through `env` or declare a fake service as a resource.
   * @example
   * ```ts
   * luqu
   *   .bind('db', postgres())
   *   .value('users', ({ db }) => createUsersRepo(db.url), { scope: 'test', needs: ['db'] });
   * ```
   */
  value<
    const Name extends string,
    const S extends ScopeKind,
    const Needs extends readonly (keyof Values<B, S> & string)[],
    V,
  >(
    name: Name,
    factory: (values: Pick<Values<B, S>, Needs[number] & keyof Values<B, S>>) => V | Promise<V>,
    options: ValueOptions<S, Needs>,
  ): Luqu<B & { readonly [K in Name]: ValueBinding<Awaited<V>, S> }>;
  /**
   * A child that explicitly redefines bindings, and optionally capabilities, by name. The parent is
   * unchanged, and every dependent follows the redefinition because references are by name.
   *
   * @param overrides - New definitions by name: a resource or factory for a resource, a factory for
   * a value (its scope and `needs` are kept). The new resource is not required to have the same
   * outputs in the types; a missing output is reported when it is planned, naming the binding.
   * @param options - `plugins` replace capabilities in the child.
   * @returns The child.
   * @throws If a name is not bound, or the definition does not fit the kind of binding.
   * @example
   * ```ts
   * const staging = lq.with({ db: external({ url: process.env.DATABASE_URL ?? '' }) });
   * ```
   */
  with(
    overrides: Overrides<B>,
    options?: { readonly plugins?: readonly ContainerPlugin[] },
  ): Luqu<B>;
}
