# Public API: luqu/vitest

<!-- Changes require maintainer review. -->

## dist/client-manifest/bind.d.ts

```text
export interface ProjectSession {
    readonly project: string;
    readonly manifest: string;
    readonly urls: Readonly<Record<string, string>>;
}
export declare function bindClients(name: string, session: ProjectSession): {
    [k: string]: {
        [k: string]: (input?: {
            readonly path?: unknown;
            readonly query?: unknown;
            readonly body?: unknown;
            readonly headers?: unknown;
        }, signal?: AbortSignal) => Promise<{
            readonly ok: true;
            readonly status: never;
            readonly data: unknown;
        } & {
            readonly response: Response;
            readonly body: string | undefined;
        }>;
    };
};
```

## dist/client-manifest/index.d.ts

```text
export { bindClients } from './bind.js';
export type { ProjectSession } from './bind.js';
```

## dist/environment/bindings.d.ts

````text
import type { Handle, Resource } from '@luqu/runtime';
/**
 * How long a binding lives.
 *
 * - `session`: once per run. Infrastructure (databases, services) lives here.
 * - `suite`: once per test file.
 * - `test`: once per test; every test gets a fresh value.
 *
 * A binding may only use bindings that live at least as long as it does.
 */
export type ScopeKind = 'session' | 'suite' | 'test';
/** Type-level record of a bound resource: its outputs. Appears in the type of a {@link Luqu}. */
export interface ResourceBinding<Outputs extends Record<string, string>> {
    readonly kind: 'resource';
    readonly outputs: Outputs;
}
/**
 * A bound resource that also hands the test a typed client; see `Luqu.bind` with a `contract`.
 *
 * @typeParam Client - The type of the `client` the test receives next to the outputs.
 */
export interface ClientBinding<Outputs extends Record<string, string>, Client> extends ResourceBinding<Outputs> {
    readonly client: Client;
}
/** Type-level record of a bound value: its type and scope. Appears in the type of a {@link Luqu}. */
export interface ValueBinding<Value, Kind extends ScopeKind> {
    readonly kind: 'value';
    readonly value: Value;
    readonly scope: Kind;
}
/** The bindings a {@link Luqu} knows, by name. */
export type Bindings = Readonly<Record<string, ResourceBinding<Record<string, string>> | ValueBinding<unknown, ScopeKind>>>;
/** The names bound in `B`. */
export type Names<B extends Bindings> = keyof B & string;
/** Scopes whose values a binding of scope `S` may use: its own and the longer-lived ones. */
type Visible<S extends ScopeKind> = S extends 'session' ? 'session' : S extends 'suite' ? 'session' | 'suite' : ScopeKind;
/** The outputs a resource exposes. */
export type OutputsOf<R> = R extends Resource<infer O> ? O : never;
/**
 * Typed stand-ins for the resources bound so far.
 *
 * A resource factory receives them and turns them into `ref(handle, 'output')` inputs; a misspelled
 * name or output does not compile.
 */
export type Handles<B extends Bindings> = {
    readonly [K in keyof B as B[K] extends ResourceBinding<Record<string, string>> ? K : never]: B[K] extends ResourceBinding<infer O> ? Handle<O> : never;
};
/** What a binding yields to the test: the outputs of a resource, or the value its factory built. */
export type ValueOf<Binding> = Binding extends ResourceBinding<infer O> ? Readonly<O> & (Binding extends {
    readonly client: infer C;
} ? {
    readonly client: C;
} : unknown) : Binding extends ValueBinding<infer V, ScopeKind> ? V : never;
/** The values a factory of scope `S` may be given: resources, and values that live at least as long. */
export type Values<B extends Bindings, S extends ScopeKind = 'test'> = {
    readonly [K in keyof B as B[K] extends ValueBinding<unknown, infer T> ? T extends Visible<S> ? K : never : K]: ValueOf<B[K]>;
};
/** Options of a value binding. */
export interface ValueOptions<Kind extends ScopeKind, Needs extends readonly string[]> {
    /** When the factory runs and how long its value lives. */
    readonly scope: Kind;
    /**
     * Bindings the factory reads. It receives exactly these, so dependencies are explicit and never
     * inferred from the function. Defaults to none.
     */
    readonly needs?: Needs;
}
/** The outputs of acquired resources by binding name; plain strings, so they can cross a process boundary. */
export type SessionOutputs = Readonly<Record<string, Readonly<Record<string, string>>>>;
/** Options for opening a run. */
export interface StartOptions {
    /** Cancels the start, or a running session, and releases everything that was acquired. */
    readonly signal?: AbortSignal;
    /**
     * Attaches to resources that a host process already acquired with `Luqu.host`: nothing is
     * started or released here, only the values of the scope are built. Every resource the names need
     * must be present.
     */
    readonly outputs?: SessionOutputs;
}
/** Resources acquired by a process on behalf of others; see `Luqu.host`. */
export interface Host extends AsyncDisposable {
    /** What to hand to the processes that run the tests, as `StartOptions.outputs`. */
    readonly outputs: SessionOutputs;
    /** Releases the resources, in reverse order. Calling it again returns the same result. */
    close(): Promise<void>;
}
/** The values of the requested names `N`, typed per binding. */
export type Selected<B extends Bindings, N extends string> = {
    readonly [K in N & keyof B]: ValueOf<B[K]>;
};
/** What `Luqu.with` accepts: a new definition for any name already bound. */
export type Overrides<B extends Bindings> = {
    readonly [K in Names<B>]?: B[K] extends ResourceBinding<Record<string, string>> ? Resource | ((handles: Handles<B>) => Resource) : (values: Values<B>) => unknown;
};
declare const none: unique symbol;
/** The bindings of a project that has bound nothing yet. */
export type NoBindings = {
    readonly [none]: never;
};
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
    scope<const M extends readonly Names<B>[]>(kind: 'suite' | 'test', names: M): Promise<Scope<B, M[number]>>;
    /**
     * Closes the open scopes inside this one, then releases what this one opened, in reverse order.
     * Calling it again returns the same result. If several cleanups fail, the errors are aggregated.
     */
    close(): Promise<void>;
}
export {};
````

## dist/environment/index.d.ts

```text
export { luqu } from './luqu.js';
export type { Bindings, ClientBinding, Handles, Host, Names, ResourceBinding, Scope, ScopeKind, SessionOutputs, Selected, StartOptions, ValueBinding, ValueOf, ValueOptions, Values, } from './bindings.js';
export type { Luqu } from './model.js';
export type { LuquRegister, LuquTest, LuquTestOptions, Runner, RunnerTest } from './runner.js';
```

## dist/environment/introspect/index.d.ts

```text
export { runIntrospection } from './run.js';
export type { IntrospectOptions, IntrospectResult } from './run.js';
```

## dist/environment/introspect/run.d.ts

```text
import type { DatabaseSchema, SchemaSource } from '@luqu/runtime';
/** Options of `Luqu.introspect`. */
export interface IntrospectOptions {
    /** Directory that holds the generated files; the schema goes to `<dir>/<name>/schema.ts`. */
    readonly dir: string;
    /** Compare with the file on disk instead of writing it; see {@link IntrospectResult.stale}. */
    readonly check?: boolean;
    /** Directory the migration command runs in; defaults to the working directory. */
    readonly cwd?: string;
    /** Cancels the run and releases the database. */
    readonly signal?: AbortSignal;
}
/** What `Luqu.introspect` reports. */
export interface IntrospectResult {
    /** The generated file: written, or compared with when `check` was set. */
    readonly path: string;
    /** What was read from the database. */
    readonly schema: DatabaseSchema;
    /** The file is missing or differs from the schema; with `check` nothing was written. */
    readonly stale: boolean;
}
/**
 * Brings a running database to its current schema, reads it and writes or checks its `schema.ts`.
 *
 * @param source - The `schema` of the resource: its migration command and its reader.
 * @param outputs - The outputs of the acquired resource; `url` is handed to the migration.
 * @param target - The binding `name` and the options of the run.
 * @returns The file, the schema and whether it was stale.
 * @throws If the migration fails or the schema cannot be read or written.
 */
export declare function runIntrospection(source: SchemaSource, outputs: Readonly<Record<string, string>>, target: {
    readonly name: string;
} & IntrospectOptions): Promise<IntrospectResult>;
```

## dist/environment/luqu.d.ts

````text
import type { Luqu } from './model.js';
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
export declare const luqu: Luqu;
````

## dist/environment/model.d.ts

````text
import type { ContainerPlugin, DatabaseClient, DatabaseSchema, Resource } from '@luqu/runtime';
import type { HttpClient } from '@luqu/http';
import type { HttpContract } from '@luqu/contracts';
import type { Bindings, ClientBinding, Handles, NoBindings, OutputsOf, Overrides, ResourceBinding, ScopeKind, ValueBinding, ValueOptions, Values } from './bindings.js';
import type { Running } from './runner.js';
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
    bind<const Name extends string, R extends Resource>(name: Name, definition: R | ((handles: Handles<B>) => R)): Luqu<B & {
        readonly [K in Name]: ResourceBinding<OutputsOf<R>>;
    }>;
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
    bind<const Name extends string, R extends Resource<{
        readonly url: string;
    }>, C extends HttpContract>(name: Name, definition: R | ((handles: Handles<B>) => R), options: {
        readonly contract: C;
    }): Luqu<B & {
        readonly [K in Name]: ClientBinding<OutputsOf<R>, HttpClient<C>>;
    }>;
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
    bind<const Name extends string, R extends Resource, const S extends DatabaseSchema>(name: Name, definition: R | ((handles: Handles<B>) => R), options: {
        readonly schema: S;
    }): Luqu<B & {
        readonly [K in Name]: ClientBinding<OutputsOf<R>, DatabaseClient<S>>;
    }>;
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
    value<const Name extends string, const S extends ScopeKind, const Needs extends readonly (keyof Values<B, S> & string)[], V>(name: Name, factory: (values: Pick<Values<B, S>, Needs[number] & keyof Values<B, S>>) => V | Promise<V>, options: ValueOptions<S, Needs>): Luqu<B & {
        readonly [K in Name]: ValueBinding<Awaited<V>, S>;
    }>;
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
    with(overrides: Overrides<B>, options?: {
        readonly plugins?: readonly ContainerPlugin[];
    }): Luqu<B>;
}
````

## dist/environment/runner.d.ts

````text
import type { Bindings, Host, Names, Scope, Selected, SessionOutputs, StartOptions } from './bindings.js';
import type { IntrospectOptions, IntrospectResult } from './introspect/index.js';
/** Declares one test in a runner: its name, the runner's own options and its body. */
export type RunnerTest<O extends object> = (name: string, options: O, fn: () => unknown) => unknown;
/**
 * What Luqu needs from a test runner. Vitest, `node:test` and others implement it with a few lines;
 * Luqu never imports any of them.
 *
 * @typeParam O - The runner's own per-test options (timeouts, retries...), passed through untouched.
 * @remarks `afterAll` must be per test file. Scopes are opened by the first test that runs, never in
 * a hook, because a runner may run hooks before the file has declared its tests (`node:test` does).
 * `outputs` returns what `luqu test` handed to this process.
 */
export interface Runner<O extends object = object> {
    /** Declares a test; `skip` and `only` declare a skipped or focused one. */
    readonly test: RunnerTest<O> & {
        readonly skip: RunnerTest<O>;
        readonly only: RunnerTest<O>;
    };
    /** Runs `fn` once after the last test of the file. */
    afterAll(fn: () => unknown): unknown;
    /** The outputs of the resources `luqu test` acquired; `undefined` outside `luqu test`. */
    outputs(): SessionOutputs | undefined;
}
/** Options of a test declared through {@link LuquTest}: the runner's own, plus the bindings it uses. */
export type LuquTestOptions<N extends readonly string[], O extends object> = O & {
    /** The bindings the test receives, and what they need. Only these are opened. */
    readonly needs: N;
};
/** Declares one test; the callback receives the bindings listed in `needs`, typed. */
export interface LuquRegister<B extends Bindings, O extends object> {
    <const N extends readonly Names<B>[]>(name: string, options: LuquTestOptions<N, O>, fn: (values: Selected<B, N[number]>) => unknown): void;
}
/** `test` of a project: declare tests that use its bindings. `skip` and `only` work as in the runner. */
export interface LuquTest<B extends Bindings, O extends object> extends LuquRegister<B, O> {
    readonly skip: LuquRegister<B, O>;
    readonly only: LuquRegister<B, O>;
}
/** The part of a `Luqu` that connects it to a runner: opening the session scope. */
interface Attachable<B extends Bindings> {
    scope(kind: 'session', names: readonly Names<B>[], options: {
        readonly outputs: SessionOutputs;
    }): Promise<Scope<B, Names<B>>>;
}
/** Connects a project to a runner; see `Luqu.test`. */
export declare function createTest<B extends Bindings, O extends object>(lq: Attachable<B>, runner: Runner<O>): LuquTest<B, O>;
/**
 * What a `Luqu` offers once it is described: start it, acquire its resources for other processes,
 * open scopes, connect it to a test runner or read the schema of a database.
 *
 * @typeParam B - The bindings declared so far; see `Luqu`.
 */
export interface Running<B extends Bindings> {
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
    start<const N extends readonly Names<B>[]>(names: N, options?: StartOptions): Promise<Selected<B, N[number]> & AsyncDisposable>;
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
    scope<const N extends readonly Names<B>[]>(kind: 'session', names: N, options?: StartOptions): Promise<Scope<B, N[number]>>;
    /**
     * Connects the project to a test runner and returns its `test` function.
     *
     * @typeParam O - The runner's own per-test options, which `test` accepts next to `needs`.
     * @param runner - The runner: `vitest` from `luqu/vitest`, or your own {@link Runner}.
     * @returns A `test` function; each test receives the bindings listed in its `needs`, typed.
     * @throws When a test runs outside `luqu test`: the resources would not exist.
     * @remarks `luqu test` acquires the resources once; each file opens its own suite scope and each
     * test its own test scope, closed when it ends. The callback receives the bindings, not the
     * runner's context. Concurrent tests are not offered.
     * @example
     * ```ts
     * export const test = lq.test(vitest);
     * test('creates a user', { needs: ['api', 'db'] }, async ({ api }) => {});
     * ```
     */
    test<O extends object>(runner: Runner<O>): LuquTest<B, O>;
    /**
     * Reads the schema of a database resource and writes it as `<dir>/<name>/schema.ts`.
     *
     * Starts the resource, runs its migration, reads its catalog and releases it; compilation never does.
     *
     * @param name - A bound resource that offers a schema, such as `postgres({ migrate })`.
     * @param options - Where to write, `check` to only compare, and cancellation.
     * @returns The file, the schema, and `stale` when `check` found the file missing or different.
     * @throws If the binding offers no schema, the migration fails, or the resource fails to start.
     * @example
     * ```ts
     * const { stale } = await lq.introspect('db', { dir: '.luqu', check: true });
     * ```
     */
    introspect(name: Names<B>, options: IntrospectOptions): Promise<IntrospectResult>;
}
export {};
````

## dist/vitest/index.d.ts

```text
export { project } from './project.js';
export type { LuquProjects } from './project.js';
export { vitest } from './vitest.js';
```

## dist/vitest/project.d.ts

```text
import { type TestAPI } from 'vitest';
import { type ProjectSession } from '../client-manifest/index.js';
export interface LuquProjects {
}
declare module 'vitest' {
    interface ProvidedContext {
        luquSession?: ProjectSession;
    }
}
/**
 * Select a named project and its typed `clients` fixture.
 * Run the suite with `luqu test`; `luqu generate` prepares editor types without starting services.
 */
export declare function project<Name extends Extract<keyof LuquProjects, string>>(name: Name): {
    readonly test: TestAPI<{
        clients: LuquProjects[Name];
    }>;
};
```

## dist/vitest/vitest.d.ts

````text
import type { TestOptions } from 'vitest';
import type { Runner, SessionOutputs } from '../environment/index.js';
declare module 'vitest' {
    interface ProvidedContext {
        /** Outputs of the resources that `luqu test` acquired; present only when run by `luqu test`. */
        luquOutputs?: SessionOutputs;
    }
}
/**
 * Vitest as a Luqu {@link Runner}: pass it to `Luqu.test`.
 *
 * `luqu test` acquires the resources once, in its main process, and provides their outputs to the
 * workers; each test file then attaches to them. Vitest's own test options (`timeout`, `retry`...)
 * go in the options of each test next to `needs`.
 *
 * @remarks Needs `isolate` (Vitest's default): each file evaluates the module that calls
 * `lq.test(vitest)` on its own, which gives it its own scopes. The first test of a file opens them,
 * so it also pays for building the `session` and `suite` values; give it a longer `timeout` if those are slow.
 * @example
 * ```ts
 * // test.ts
 * import { vitest } from 'luqu/vitest';
 * import lq from './luqu.config';
 * export const test = lq.test(vitest);
 *
 * // users.test.ts
 * import { test } from './test';
 * test('creates a user', { needs: ['api'], timeout: 10_000 }, async ({ api }) => {
 *   await fetch(`${api.url}/users`, { method: 'POST' });
 * });
 * ```
 */
export declare const vitest: Runner<TestOptions>;
````
