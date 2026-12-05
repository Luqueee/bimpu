# Public API: @luqu/runtime

<!-- Changes require maintainer review. -->

## dist/containers/conformance.d.ts

````text
import type { ContainerConformanceCheck, ContainerConformanceOptions, ContainerRuntime } from './model.js';
/**
 * The checks every {@link ContainerRuntime} must pass: labels, random and pinned ports, exec,
 * idempotent removal and leaving nothing behind when a run is aborted.
 *
 * @param runtime - The runtime under test.
 * @param options - The image to run.
 * @returns Checks to run one by one from your test runner; they need a real platform.
 * @remarks Pinned ports can collide across sessions; the default random port avoids this.
 * @example
 * ```ts
 * for (const check of runContainerConformance(docker())) it(check.name, () => check.run());
 * ```
 */
export declare function runContainerConformance(runtime: ContainerRuntime, options?: ContainerConformanceOptions): readonly ContainerConformanceCheck[];
````

## dist/containers/index.d.ts

```text
export { runContainerConformance } from './conformance.js';
export { validateHostPorts } from './model.js';
export type { ContainerConformanceCheck, ContainerConformanceOptions, ContainerPlugin, ContainerRuntime, ContainerSpec, RunningContainer, } from './model.js';
```

## dist/containers/model.d.ts

```text
/** What to run: one container, described independently of the platform that runs it. */
export interface ContainerSpec {
    readonly image: string;
    /** Environment variables. They often hold secrets: adapters never put them in errors. */
    readonly env?: Readonly<Record<string, string>>;
    /** Container ports to publish on 127.0.0.1, randomly unless specified in `hostPorts`. */
    readonly ports: readonly number[];
    /**
     * Host ports keyed by container port.
     *
     * @remarks Pinned ports collide when sessions run together; random ports avoid this.
     */
    readonly hostPorts?: Readonly<Record<number, number>>;
    /** Overrides the image command. */
    readonly command?: readonly string[];
    /** Labels set on the container; they let leftovers be found and removed later. */
    readonly labels: Readonly<Record<string, string>>;
}
/**
 * Validates requested host port mappings.
 *
 * @param spec - Container ports and requested host ports.
 * @returns Nothing when the mappings are valid.
 * @throws If a host port is invalid or its container port is not published.
 */
export declare function validateHostPorts(spec: ContainerSpec): void;
/** A started container. */
export interface RunningContainer {
    readonly id: string;
    /** Where published ports are reachable from the test process. */
    readonly host: string;
    /** Container port to the host port it was published on. */
    readonly ports: Readonly<Record<number, number>>;
    /** Runs a command inside the container and waits for it. */
    exec(command: readonly string[], signal: AbortSignal): Promise<{
        exitCode: number;
        stdout: string;
    }>;
    /** Everything the container wrote to stdout and stderr so far. */
    logs(): Promise<string>;
    /** Stops and removes the container. Removing a container that is already gone succeeds. */
    remove(signal: AbortSignal): Promise<void>;
}
/** The port every container platform implements; resources only ever see this. */
export interface ContainerRuntime {
    /**
     * Pulls the image if needed, then creates and starts a container.
     *
     * @param spec - What to run.
     * @param signal - Aborting it cancels the start and removes whatever was created.
     * @returns The running container.
     * @throws If the container cannot be started; the container is removed first.
     */
    run(spec: ContainerSpec, signal: AbortSignal): Promise<RunningContainer>;
    /** Lists container IDs matching the exact label, including stopped containers. */
    listByLabel(label: {
        readonly key: string;
        readonly value: string;
    }): Promise<readonly string[]>;
}
export interface ContainerConformanceOptions {
    /** An image that provides `httpd` and `sleep`, such as busybox; default `busybox:1.36`. */
    readonly image?: string;
}
/** One check of the conformance suite. */
export interface ContainerConformanceCheck {
    readonly name: string;
    /** Rejects when the runtime breaks the contract. */
    run(): Promise<void>;
}
/**
 * A container runtime that a project registers as the `containers` capability.
 *
 * It is still a {@link ContainerRuntime}, so it can also be used directly.
 */
export type ContainerPlugin = ContainerRuntime & {
    readonly capability: 'containers';
};
```

## dist/execution/errors.d.ts

```text
/**
 * A resource failed while the session was running.
 *
 * `cause` is the original error from the provider. `cleanup` holds the failures of releasing what
 * had been acquired, so a failure never hides another. `id` is the key of the failing resource in
 * the environment and `phase` the step that failed: `acquire`, `ready` or `release`.
 */
export declare class ResourceError extends Error {
    readonly id: string;
    readonly phase: 'acquire' | 'ready' | 'release';
    readonly cleanup: ResourceError[];
    constructor(id: string, phase: 'acquire' | 'ready' | 'release', cause: unknown);
}
```

## dist/execution/index.d.ts

```text
export { ResourceError } from './errors.js';
export { withSession } from './session.js';
export type { Session, SessionOptions } from './model.js';
```

## dist/execution/model.d.ts

```text
import type { Capabilities } from '../resources/index.js';
/** What the callback of `withSession` receives. */
export interface Session {
    /** Unique id of this session, also the `luqu.session` label of the containers it created. */
    readonly id: string;
    /** The outputs of every resource, by resource name. */
    readonly outputs: Readonly<Record<string, Record<string, string>>>;
}
export interface SessionOptions {
    /** Cancels the session: what was acquired is released and `withSession` rejects with the reason. */
    readonly signal?: AbortSignal;
    /** How many resources of the same level start at once; default 4. */
    readonly concurrency?: number;
    /** Platform services providers may use, such as the container runtime. */
    readonly capabilities?: Capabilities;
    /** Deadline for releasing resources, independent of failure or cancellation; default 30 000. */
    readonly cleanupTimeoutMs?: number;
}
```

## dist/execution/session.d.ts

````text
import type { Environment } from '../resources/index.js';
import type { Session, SessionOptions } from './model.js';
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
export declare function withSession<T>(environment: Environment, use: (session: Session) => Promise<T>, options?: SessionOptions): Promise<T>;
````

## dist/graph/errors.d.ts

```text
/** The resources of an environment reference each other in a loop; `message` shows the loop. */
export declare class CycleError extends Error {
    constructor(path: readonly string[]);
}
```

## dist/graph/index.d.ts

```text
export { CycleError } from './errors.js';
export { plan } from './plan.js';
export { select } from './select.js';
```

## dist/graph/plan.d.ts

````text
import type { Environment } from '../resources/index.js';
/**
 * Orders an environment into levels that can start in parallel.
 *
 * Nothing is started: use it to validate an environment, or to see what would start and when.
 *
 * @param environment - Resources by name.
 * @returns Levels of resource names; every resource appears after the ones it references, and
 * declaration order is kept inside a level.
 * @throws {@link CycleError} if resources reference each other in a loop.
 * @throws If a reference points at a resource, binding or output that does not exist; the
 * message names the referrer, the input and the output.
 * @example
 * ```ts
 * plan({ db, api }); // [['db'], ['api']]
 * ```
 */
export declare function plan(environment: Environment): readonly (readonly string[])[];
````

## dist/graph/select.d.ts

```text
import type { Environment } from '../resources/index.js';
/**
 * The part of an environment needed by some resources: those, plus everything they reference.
 *
 * @param environment - Resources by name.
 * @param names - The resources to keep.
 * @returns A new environment in declaration order, ready for `plan` or `withSession`.
 * @throws If a name, or a binding referenced along the way, is not in the environment.
 */
export declare function select(environment: Environment, names: readonly string[]): Environment;
```

## dist/index.d.ts

```text
export { service, withEnvironment } from './processes/index.js';
export type { ServiceOptions, ServiceProcess } from './processes/index.js';
export { container, external } from './providers/index.js';
export type { Address, ContainerOptions, ContainerOutputs } from './providers/index.js';
export { handle, isRow, ref } from './resources/index.js';
export type { AcquireContext, BindingRef, Capabilities, Environment, Handle, Lease, Provider, Ref, ColumnSchema, ColumnType, DatabaseClient, DatabaseSchema, Key, Resource, ResourceRef, Row, SchemaSource, TableSchema, Where, } from './resources/index.js';
export { CycleError, plan, select } from './graph/index.js';
export { ResourceError, withSession } from './execution/index.js';
export type { Session, SessionOptions } from './execution/index.js';
export { runContainerConformance, validateHostPorts } from './containers/index.js';
export type { ContainerConformanceCheck, ContainerConformanceOptions, ContainerPlugin, ContainerRuntime, ContainerSpec, RunningContainer, } from './containers/index.js';
```

## dist/processes/environment.d.ts

```text
import type { ServiceProcess } from './model.js';
/**
 * Runs `use` once every service is ready, then stops them in reverse startup order.
 *
 * This is the service-only entry point behind `luqu test`; for databases, containers and
 * references between resources use `withSession`.
 *
 * @param services - Processes by name; `env: { X: { service: 'other' } }` starts `other` first and
 * passes its URL.
 * @param use - Work to run, given the URL of every service by name.
 * @param signal - Cancels the start and stops what had started.
 * @returns What `use` returned.
 * @throws If a service does not become ready (the message names it), exits early, references a
 * missing service, or the references form a loop; services already started are stopped.
 */
export declare function withEnvironment<TResult>(services: Readonly<Record<string, ServiceProcess>>, use: (urls: Readonly<Record<string, string>>) => Promise<TResult>, signal?: AbortSignal): Promise<TResult>;
```

## dist/processes/index.d.ts

```text
export { service } from './service.js';
export type { ServiceOptions } from './service.js';
export { withEnvironment } from './environment.js';
export type { ServiceProcess } from './model.js';
```

## dist/processes/model.d.ts

```text
/** How to start a local HTTP process and when it counts as ready. */
export interface ServiceProcess {
    /** Working directory. */
    readonly cwd: string;
    /** Executable and arguments; no shell is involved. */
    readonly command: readonly string[];
    /** Environment variables; `{ service }` takes the URL of another service of `withEnvironment`. */
    readonly env?: Readonly<Record<string, string | {
        readonly service: string;
    }>>;
    /** The process prints `LUQU_READY <url>`; then `path` must answer 2xx within `timeoutMs`. */
    readonly ready: {
        readonly path: string;
        readonly timeoutMs: number;
    };
}
```

## dist/processes/service.d.ts

````text
import type { Ref, Resource } from '../resources/index.js';
import type { ServiceProcess } from './model.js';
export interface ServiceOptions {
    /** Executable and arguments; no shell is involved. */
    readonly command: readonly string[];
    /** Working directory; defaults to the current one. */
    readonly cwd?: string;
    /** Environment of the process; values may be references to other resources. */
    readonly env?: Readonly<Record<string, string | Ref>>;
    /** The process announces `LUQU_READY <url>` on stdout; Luqu then waits for `path` to answer 2xx. */
    readonly ready: {
        readonly path: string;
        readonly timeoutMs?: number;
    };
}
/**
 * A local HTTP process that Luqu starts for the session and stops afterwards.
 *
 * The process picks its own port and prints `LUQU_READY http://127.0.0.1:<port>` on stdout; Luqu
 * then waits for `ready.path` to answer 2xx and exposes the base URL as the `url` output.
 *
 * @param options - Command, working directory, environment and readiness.
 * @returns A resource with the output `url`. Put references in `env` to start after other resources.
 * @example
 * ```ts
 * service({
 *   command: ['go', 'run', '.'],
 *   cwd: './backend',
 *   env: { DATABASE_URL: ref(db, 'url') },
 *   ready: { path: '/health' },
 * });
 * ```
 */
export declare function service(options: ServiceOptions): Resource<{
    url: string;
}, ServiceProcess>;
````

## dist/providers/container.d.ts

````text
import type { Ref, Resource } from '../resources/index.js';
/** Where a published container port is reachable from the test process. */
export interface Address {
    readonly host: string;
    readonly port: number;
}
export interface ContainerOptions<Extra extends string = string> {
    /** Image reference, pulled when it is not present. */
    readonly image: string;
    /** Container port to publish on 127.0.0.1; it becomes the `port` and `address` outputs. */
    readonly port?: number;
    /**
     * Host port for `port`; requires `port` to be set.
     *
     * @remarks Pinned ports collide when sessions run together; random ports avoid this.
     */
    readonly hostPort?: number;
    /** Environment of the container; values may be references to other resources. */
    readonly env?: Readonly<Record<string, string | Ref>>;
    /** Overrides the image command. */
    readonly command?: readonly string[];
    /** Ready when this command exits 0 inside the container; by default when `port` accepts TCP. */
    readonly ready?: {
        readonly exec: readonly string[];
        readonly timeoutMs?: number;
    };
    /** Extra outputs derived from the published address, such as a connection URL. */
    readonly expose?: Readonly<Record<Extra, (address: Address) => string>>;
}
/** The outputs of a container resource: the built-in ones plus the keys of `expose`. */
export type ContainerOutputs<Extra extends string = string> = {
    /** Where the published port is reachable. */
    readonly host: string;
    /** The published host port, as a string. */
    readonly port: string;
    /** `host:port`. */
    readonly address: string;
} & {
    readonly [K in Extra]: string;
};
/**
 * A container that Luqu starts for the session and removes afterwards.
 *
 * It needs the `containers` capability (`luqu.use(docker())`, or `capabilities.containers` in
 * `withSession`); without it the session fails with a message that says so. The container is
 * labelled with `luqu.session` and `luqu.resource`, and removed even when the session fails.
 *
 * @typeParam Extra - Names of the extra outputs declared in `expose`.
 * @param options - Image, published port, environment, readiness and derived outputs.
 * @returns A resource with the outputs `host`, `port`, `address` and one per `expose` key.
 * @throws If an `expose` key is reserved or `hostPort` is set without `port`.
 * @remarks Pinned host ports collide across concurrent sessions; the default random port does not.
 * @example
 * ```ts
 * const redis = container({
 *   image: 'redis:7',
 *   port: 6379,
 *   ready: { exec: ['redis-cli', 'ping'] },
 *   expose: { url: ({ host, port }) => `redis://${host}:${port}` },
 * });
 * ```
 */
export declare function container<const Extra extends string = never>(options: ContainerOptions<Extra>): Resource<ContainerOutputs<Extra>>;
````

## dist/providers/external.d.ts

````text
import type { Resource } from '../resources/index.js';
/**
 * Infrastructure that already exists: staging, a shared database, a service someone else runs.
 *
 * Luqu never starts, resets or removes it, and does not check that it is reachable.
 *
 * @param outputs - The outputs to expose, by name; they may hold secrets, so never log them.
 * @returns A borrowed resource that exposes exactly these outputs; use it wherever the owned
 * resource it stands in for would be used, for example in `luqu.with({ db: external({ url }) })`.
 * @example
 * ```ts
 * const db = external({ url: process.env.DATABASE_URL ?? '' });
 * ```
 */
export declare function external<const O extends Record<string, string>>(outputs: O): Resource<{
    readonly [K in keyof O]: string;
}, O>;
````

## dist/providers/index.d.ts

```text
export { container } from './container.js';
export type { Address, ContainerOptions, ContainerOutputs } from './container.js';
export { external } from './external.js';
```

## dist/resources/index.d.ts

```text
export { handle, ref, refTarget } from './reference.js';
export { isRow } from './schema.js';
export type { ColumnSchema, ColumnType, DatabaseClient, DatabaseSchema, Key, Row, SchemaSource, TableSchema, Where, } from './schema.js';
export type { AcquireContext, BindingRef, Capabilities, Environment, Handle, Lease, Provider, Ref, Resource, ResourceRef, } from './model.js';
```

## dist/resources/model.d.ts

```text
import type { ContainerRuntime } from '../containers/index.js';
import type { SchemaSource } from './schema.js';
/**
 * Platform services a provider may ask the session for.
 *
 * @remarks A missing capability is reported by the provider that needs it, with a message that says
 * what to register; it is never replaced by a no-op.
 */
export interface Capabilities {
    /** Where containers run, for example the result of `docker()` from `@luqu/containers`. */
    readonly containers?: ContainerRuntime;
}
/** What a provider receives when the session acquires one resource. */
export interface AcquireContext {
    /** The key the resource has in the environment. */
    readonly id: string;
    /** Unique id of the running session; useful to label what the provider creates. */
    readonly session: string;
    /** Aborts when the session is cancelled or another resource failed; stop long work when it does. */
    readonly signal: AbortSignal;
    readonly capabilities: Capabilities;
}
/**
 * A resource that has been acquired and is, or soon will be, usable.
 *
 * @typeParam Outputs - The named string values the resource exposes to dependents and to the test.
 */
export interface Lease<Outputs extends Record<string, string>> {
    /** Values dependents can read through `ref`. They may be filled in until `Lease.ready` resolves. */
    readonly outputs: Outputs;
    /** Rejects if the resource dies after `acquire`; the session then aborts and releases everything. */
    readonly failed?: Promise<never>;
    /** Resolves when the resource accepts work; rejects if it does not become ready in time. */
    ready(signal: AbortSignal): Promise<void>;
    /** Stops and removes what `acquire` created. Called once, in reverse acquisition order. */
    release(signal: AbortSignal): Promise<void>;
}
/**
 * How one kind of resource is acquired.
 *
 * @typeParam Config - The static configuration the resource carries.
 * @typeParam Outputs - The outputs of the lease it produces.
 */
export interface Provider<Config, Outputs extends Record<string, string>> {
    /** Human-readable kind, such as `container` or `process`. */
    readonly kind: string;
    /** `owned` resources are released by the session; `borrowed` ones already exist and are never touched. */
    readonly ownership: 'owned' | 'borrowed';
    /** Every output name a lease may expose; `plan` rejects a reference to any other name. */
    readonly outputs: readonly string[];
    /**
     * Starts the resource.
     *
     * @param config - The resource configuration.
     * @param inputs - The configured inputs with every reference already resolved to its value.
     * @param context - Session facts and capabilities.
     * @remarks Errors must not include secrets: they are shown to the user verbatim.
     */
    acquire(config: Config, inputs: Readonly<Record<string, string>>, context: AcquireContext): Promise<Lease<Outputs>>;
}
/**
 * A description of something an environment needs: an immutable value, not a running thing.
 *
 * @typeParam Outputs - The outputs dependents can reference.
 * @typeParam Config - The provider-specific configuration.
 */
export interface Resource<Outputs extends Record<string, string> = Record<string, string>, Config = unknown> {
    readonly kind: string;
    readonly provider: Provider<Config, Outputs>;
    readonly config: Config;
    /** Values handed to the provider; a {@link Ref} makes this resource depend on another one. */
    readonly inputs: Readonly<Record<string, string | Ref>>;
    /** Present on resources that hold structured data; read by `Luqu.introspect`. */
    readonly schema?: SchemaSource;
}
/** A reference to an output of a resource object (see {@link ref}). */
export interface ResourceRef<K extends string = string> {
    readonly resource: {
        readonly kind: string;
    };
    readonly output: K;
    readonly type: 'luqu.ref';
}
/**
 * A reference to an output of whatever is bound under a name in the environment that is finally
 * planned, so a scoped redefinition of that name re-points every dependent.
 */
export interface BindingRef<K extends string = string> {
    readonly binding: string;
    readonly output: K;
    readonly type: 'luqu.ref';
}
/** A dependency on an output of another resource; created with {@link ref}. */
export type Ref<K extends string = string> = ResourceRef<K> | BindingRef<K>;
/**
 * Typed stand-in for the resource bound under `binding`, created with {@link handle}.
 *
 * @typeParam Outputs - The outputs of the bound resource; exists only for the type checker.
 */
export interface Handle<Outputs extends Record<string, string> = Record<string, string>> {
    readonly type: 'luqu.handle';
    readonly binding: string;
    readonly outputs?: Outputs;
}
/** Resources by name. The key is the identity used in plans, errors and session outputs. */
export type Environment = Readonly<Record<string, Resource>>;
```

## dist/resources/reference.d.ts

````text
import type { Environment, Handle, Ref, Resource } from './model.js';
/**
 * Creates a typed stand-in for the resource that is, or will be, bound under `binding`.
 *
 * @typeParam O - The outputs the bound resource exposes; checked by {@link ref}.
 * @param binding - The key in the environment.
 * @returns A handle to pass to {@link ref}. It carries no runtime state.
 * @example
 * ```ts
 * const db = handle<{ url: string }>('db');
 * service({ command: ['./api'], env: { DATABASE_URL: ref(db, 'url') }, ready: { path: '/health' } });
 * ```
 */
export declare function handle<O extends Record<string, string>>(binding: string): Handle<O>;
/**
 * Makes a resource depend on an output of another one.
 *
 * Pass the resource itself to point at that exact object, or a {@link handle} to point at whatever
 * is bound under that name when the environment is planned.
 *
 * @param target - The resource, or a handle to it.
 * @param output - An output name the resource declares; a misspelled name does not compile.
 * @returns A reference to use as an input (`env` value) of another resource. Its value is
 * resolved only after the target is ready, and the target is started first.
 * @example
 * ```ts
 * const db = postgres();
 * const api = service({ command: ['./api'], env: { DATABASE_URL: ref(db, 'url') }, ready: { path: '/' } });
 * ```
 */
export declare function ref<O extends Record<string, string>, C, K extends keyof NoInfer<O> & string>(target: Resource<O, C> | Handle<O>, output: K): Ref<K>;
/** The environment key a reference points at, if the environment contains it. */
export declare function refTarget(input: Ref, ids: ReadonlyMap<object, string>, environment: Environment): string | undefined;
````

## dist/resources/schema.d.ts

```text
/** The kinds of value a column holds in TypeScript, whatever its database type is. */
export type ColumnType = 'string' | 'number' | 'boolean' | 'json' | 'date' | 'bytes';
/** One column of a table. */
export interface ColumnSchema {
    readonly type: ColumnType;
    /** Whether the column accepts `NULL`, so its value is `T | null`. */
    readonly nullable: boolean;
}
/** One table: its columns by name and the columns of its primary key, in key order. */
export interface TableSchema {
    readonly columns: Readonly<Record<string, ColumnSchema>>;
    readonly primaryKey: readonly string[];
}
/** The tables of a database by name; what introspection reads and generation writes. */
export type DatabaseSchema = Readonly<Record<string, TableSchema>>;
type ValueOf<C extends ColumnSchema> = {
    string: string;
    number: number;
    boolean: boolean;
    json: unknown;
    date: Date;
    bytes: Uint8Array;
}[C['type']];
/**
 * The row type of a table: one property per column, `null` where the column is nullable.
 *
 * @typeParam T - A table of a {@link DatabaseSchema}, usually `typeof schema.users` of a generated file.
 */
export type Row<T extends TableSchema> = {
    readonly [K in keyof T['columns']]: T['columns'][K]['nullable'] extends true ? ValueOf<T['columns'][K]> | null : ValueOf<T['columns'][K]>;
};
type Comparable = 'string' | 'number' | 'boolean' | 'date';
/**
 * Equality filter of a table: columns and the value each must have (`null` matches `NULL`).
 * `json` and `bytes` columns cannot be compared and are not offered.
 */
export type Where<T extends TableSchema> = {
    readonly [K in keyof T['columns'] as T['columns'][K]['type'] extends Comparable ? K : never]?: Row<T>[K & keyof Row<T>];
};
/** The primary key of a table: the value of a single-column key, or an object of its columns. */
export type Key<T extends TableSchema> = T['primaryKey'] extends readonly [infer K] ? K extends keyof Row<T> ? Row<T>[K] : never : Pick<Row<T>, T['primaryKey'][number] & keyof Row<T>>;
/**
 * Read-only access to the rows of a database, typed by its generated schema. For assertions on
 * persisted state; there are no writes.
 *
 * @typeParam S - The generated `schema`, so table names, keys, filters and rows are checked.
 * @remarks Disposing it (`await using`, or the scope that built it) closes its connection.
 */
export interface DatabaseClient<S extends DatabaseSchema> extends AsyncDisposable {
    /**
     * One row by primary key.
     *
     * @param table - A table of the schema; it needs a primary key.
     * @param key - The key value, or an object of the key columns when the key has several.
     * @returns The row, or `undefined` when none has that key.
     * @throws If the table has no primary key, or the row does not match the schema (stale `schema.ts`).
     */
    get<const T extends keyof S & string>(table: T, key: Key<S[T]>): Promise<Row<S[T]> | undefined>;
    /**
     * The rows whose columns equal the filter, ordered by primary key.
     *
     * @param table - A table of the schema.
     * @param where - Equality filter; every row when omitted.
     * @returns The rows.
     * @throws If a row does not match the schema (stale `schema.ts`).
     */
    find<const T extends keyof S & string>(table: T, where?: Where<S[T]>): Promise<readonly Row<S[T]>[]>;
    /**
     * How many rows equal the filter.
     *
     * @param table - A table of the schema.
     * @param where - Equality filter; every row when omitted.
     * @returns The count.
     */
    count<const T extends keyof S & string>(table: T, where?: Where<S[T]>): Promise<number>;
}
/**
 * Whether `value` has the shape the table declares: every column present with a value of its type,
 * `null` only where it is nullable. A guard, not a conversion: it is how a client tells a row it
 * can trust from a stale schema.
 *
 * @param table - The table of the generated schema.
 * @param value - A row as the driver returned it.
 * @returns `true` when `value` is a `Row<T>`.
 */
export declare function isRow<T extends TableSchema>(table: T, value: unknown): value is Row<T>;
/**
 * How a resource tells its schema, for `Luqu.introspect`. Only resources that hold structured data
 * (databases) offer it.
 */
export interface SchemaSource {
    /**
     * Command that brings the database to its current schema, run on this machine with the
     * connection URL in `DATABASE_URL`, after the resource is ready and before it is read.
     */
    readonly migrate?: readonly string[];
    /**
     * Reads the schema of the running resource.
     *
     * @param outputs - The outputs of the acquired resource, such as `url`.
     * @param signal - Aborts when the run is cancelled.
     * @returns The tables with their columns and primary keys.
     */
    introspect(outputs: Readonly<Record<string, string>>, signal: AbortSignal): Promise<DatabaseSchema>;
    /**
     * Opens read access to the running resource, typed by its generated schema; see `Luqu.bind` with `schema`.
     *
     * @param outputs - The outputs of the acquired resource, such as `url`.
     * @param schema - The generated `schema`, which names the tables, columns and keys to read.
     * @returns The client; the scope that holds it disposes it.
     */
    client?<S extends DatabaseSchema>(outputs: Readonly<Record<string, string>>, schema: S): Promise<DatabaseClient<S>>;
}
export {};
```
