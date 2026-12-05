import type { ContainerPlugin, Resource } from '@luqu/runtime';
import type { HttpClient } from '@luqu/http';
import type { HttpContract } from '@luqu/contracts';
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
} from './bindings';

/**
 * One open level of a run. Closing it releases what it opened, in reverse order.
 *
 * @remarks `AsyncDisposable`: `await using scope = await lq.scope('session', [...])` closes it for you.
 */
export interface Scope<B extends Bindings, N extends string> extends AsyncDisposable {
  /** Which level this is. */
  readonly kind: ScopeKind;
  /** The requested bindings that exist at this level or an enclosing one. */
  readonly values: Selected<B, N>;
  /**
   * Opens a shorter-lived scope inside this one. It builds only the values of its own kind and
   * reuses everything an enclosing scope opened.
   *
   * @param kind - `suite` or `test`; it must be shorter-lived than this scope.
   * @param names - The bindings wanted; their resources must have been acquired by the session.
   * @throws If a binding of a longer-lived scope was not opened by an enclosing scope.
   * @example
   * ```ts
   * const test = await suite.scope('test', ['user']);
   * ```
   */
  scope<const M extends readonly Names<B>[]>(
    kind: 'suite' | 'test',
    names: M,
  ): Promise<Scope<B, M[number]>>;
  /**
   * Closes the open scopes inside this one, then releases what this one opened, in reverse order.
   * Calling it again returns the same result. If several cleanups fail, the errors are aggregated.
   */
  close(): Promise<void>;
}

type Overrides<B extends Bindings> = {
  readonly [K in Names<B>]?: B[K] extends ResourceBinding<Record<string, string>>
    ? Resource | ((handles: Handles<B>) => Resource)
    : (values: Values<B>) => unknown;
};

declare const none: unique symbol;

/** The bindings of a project that has bound nothing yet. */
export type NoBindings = { readonly [none]: never };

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
export interface Luqu<B extends Bindings = NoBindings> {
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
   * Declares a service whose HTTP API is described by a contract, so the test gets a typed client.
   *
   * The test receives the outputs plus a `client` typed by the contract, aimed at `url`.
   *
   * @typeParam R - The resource; it must expose a `url` output, as `service` does.
   * @typeParam C - The contract, for example from `http.define`.
   * @param name - Unique in this scope.
   * @param definition - The resource, or a factory that receives the handles of earlier resources.
   * @param options - `contract`: the operations the service implements.
   * @returns A new `Luqu` whose `name` yields `{ url, client }`.
   * @throws If the name is already bound.
   * @remarks The contract is what the test expects, not derived from the service. `with` keeps it.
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
   *   .bind('users', ({ db }) => createUsersRepo(db.url), { scope: 'test', needs: ['db'] });
   * ```
   */
  bind<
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
   * @param options - `use` replaces capabilities in the child.
   * @returns The child.
   * @throws If a name is not bound, or the definition does not fit the kind of binding.
   * @example
   * ```ts
   * const staging = lq.with({ db: external({ url: process.env.DATABASE_URL ?? '' }) });
   * ```
   */
  with(overrides: Overrides<B>, options?: { readonly use?: readonly ContainerPlugin[] }): Luqu<B>;
  /**
   * Acquires the named bindings and everything they need, opens the session, suite and test scopes
   * at once, and returns the values.
   *
   * It is the shortest way to use a project from any runner. Release happens when the result is
   * disposed (`await using`), in reverse order of acquisition, even if the test failed.
   *
   * @param names - What to start. Only these, and what they need, are acquired.
   * @param options - Cancellation.
   * @returns The requested values by name, plus `[Symbol.asyncDispose]`.
   * @throws If a name is not bound, or a resource fails to start (a `ResourceError` whose `id` and
   * `phase` say which and when; what had started is released first). A failure of a service after
   * `start` returned is reported when the result is disposed.
   * @example
   * ```ts
   * test('creates a user', async () => {
   *   await using env = await lq.start(['api', 'db']);
   *   await fetch(`${env.api.url}/users`, { method: 'POST' });
   * });
   * ```
   */
  start<const N extends readonly Names<B>[]>(
    names: N,
    options?: StartOptions,
  ): Promise<Selected<B, N[number]> & AsyncDisposable>;
  /**
   * Acquires resources and nothing else, for a process that runs tests elsewhere.
   *
   * A test runner with workers acquires the infrastructure once in its main process, hands
   * the `outputs` of the {@link Host} to the workers, and each worker attaches with `scope('session', names,
   * { outputs })`. Values are never acquired here: they are built where the tests run.
   *
   * @param names - Bindings to acquire, with what they need; every resource when omitted.
   * @param options - Cancellation.
   * @returns The outputs to hand over, and `close()` (or `await using`) to release.
   * @throws Like `Luqu.start`.
   * @example
   * ```ts
   * await using host = await lq.host();
   * await runTests({ provide: { outputs: host.outputs } });
   * ```
   */
  host(names?: readonly Names<B>[], options?: Pick<StartOptions, 'signal'>): Promise<Host>;
  /**
   * Opens the longest-lived scope: acquires the resources `names` need and builds their session
   * values. Open shorter-lived scopes inside it with `Scope.scope`.
   *
   * It is what a test-runner integration uses: one session per run, a suite scope per file, a test
   * scope per test.
   *
   * @param kind - Always `'session'`; shorter scopes are opened from the result.
   * @param names - The bindings to open. Include everything any test inside will ask for.
   * @param options - Cancellation, and `outputs` to attach to resources a `Luqu.host` already
   * acquired instead of acquiring them.
   * @returns The session scope. Close it (or `await using`) to release everything.
   * @throws Like `Luqu.start`.
   * @example
   * ```ts
   * await using session = await lq.scope('session', ['db', 'users']);
   * const suite = await session.scope('suite', ['db', 'users']);
   * const test = await suite.scope('test', ['users']);
   * await test.close();
   * ```
   */
  scope<const N extends readonly Names<B>[]>(
    kind: 'session',
    names: N,
    options?: StartOptions,
  ): Promise<Scope<B, N[number]>>;
}
