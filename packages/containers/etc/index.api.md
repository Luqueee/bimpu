# Public API: @luqu/containers

<!-- Changes require maintainer review. -->

## dist/engines/docker/api/client.d.ts

```text
import type { ContainerSpec } from '@luqu/runtime';
export interface DockerClient {
    imageExists(image: string): Promise<boolean>;
    pull(image: string, signal: AbortSignal): Promise<void>;
    create(spec: ContainerSpec, name: string): Promise<string>;
    start(id: string): Promise<void>;
    ports(id: string, ports: readonly number[]): Promise<Readonly<Record<number, number>>>;
    exec(id: string, command: readonly string[], signal: AbortSignal): Promise<{
        readonly exitCode: number;
        readonly stdout: string;
    }>;
    logs(id: string): Promise<string>;
    remove(id: string): Promise<void>;
    listByLabel(label: {
        readonly key: string;
        readonly value: string;
    }): Promise<readonly string[]>;
}
```

## dist/engines/docker/api/index.d.ts

```text
export { createApiRuntime } from './loader.js';
export { createRuntime } from './runtime.js';
export type { DockerClient } from './client.js';
export type { ContainerConnection } from './model.js';
```

## dist/engines/docker/api/loader.d.ts

```text
import type { ContainerConnection } from './model.js';
/** Loads the optional Docker client only when the runtime is used. */
export declare function createApiRuntime(connection?: ContainerConnection): import("@luqu/runtime").ContainerRuntime;
```

## dist/engines/docker/api/model.d.ts

```text
/** Daemon connection for the `api` transport. Without options the adapter honors DOCKER_HOST and the default socket. */
export interface ContainerConnection {
    /** Unix socket or named pipe of the daemon; use instead of `host`. */
    readonly socketPath?: string;
    /** Hostname of a remote daemon. */
    readonly host?: string;
    /** Port of a remote daemon. */
    readonly port?: number;
    /** Scheme for a remote daemon. */
    readonly protocol?: 'http' | 'https';
}
```

## dist/engines/docker/api/runtime.d.ts

```text
import type { ContainerRuntime } from '@luqu/runtime';
import type { DockerClient } from './client.js';
/** Injects a client for the runtime without connecting eagerly. */
export declare function createRuntime(load: () => Promise<DockerClient>): ContainerRuntime;
```

## dist/engines/docker/docker.d.ts

````text
import type { ContainerPlugin } from '@luqu/runtime';
import type { DockerOptions } from './model.js';
/**
 * The container platform capability backed by Docker.
 *
 * Register it with `luqu.use(docker())`, or pass it as `capabilities.containers` to `withSession`.
 * Nothing is loaded or contacted until the first container is started.
 *
 * @param options - How to talk to Docker: `via: 'cli'` (default) runs the `docker` binary and uses
 * your `docker login` credentials; `via: 'api'` uses the Engine API and needs the optional peer
 * `dockerode`.
 * @returns A {@link ContainerPlugin}: a container runtime that `luqu.use` recognizes.
 * @throws If `via` names a transport that does not exist.
 * @example
 * ```ts
 * const lq = luqu.use(docker());                                   // CLI, no extra dependency
 * const viaApi = luqu.use(docker({ via: 'api', connection: { socketPath: '/var/run/docker.sock' } }));
 * ```
 */
export declare function docker(options?: DockerOptions): ContainerPlugin;
````

## dist/engines/docker/index.d.ts

```text
export { docker } from './docker.js';
export type { ContainerConnection, DockerOptions } from './model.js';
```

## dist/engines/docker/model.d.ts

```text
import type { ContainerConnection } from './api/index.js';
export type { ContainerConnection };
/** Default: runs the `docker` binary, no dependencies. */
interface CliOptions {
    readonly via?: 'cli';
    /** Path or name of the executable; default `docker`. */
    readonly binary?: string;
}
/** Docker Engine API through a socket; needs the optional `dockerode` peer. */
interface ApiOptions {
    readonly via: 'api';
    /** Where the daemon is; default is `DOCKER_HOST` or the default socket. */
    readonly connection?: ContainerConnection;
}
/** `via` chooses how Luqu talks to Docker; the platform is always Docker. */
export type DockerOptions = CliOptions | ApiOptions;
```

## dist/engines/index.d.ts

```text
export { docker } from './docker/index.js';
export type { ContainerConnection, DockerOptions } from './docker/index.js';
export { testcontainers } from './testcontainers/index.js';
```

## dist/engines/testcontainers/index.d.ts

```text
export { testcontainers } from './testcontainers.js';
```

## dist/engines/testcontainers/testcontainers.d.ts

````text
import type { ContainerPlugin } from '@luqu/runtime';
/**
 * The container platform capability backed by the Testcontainers library.
 *
 * Register it with `luqu.use(testcontainers())`. It is a container engine of its own, next to
 * `docker()`: it needs the optional peer `testcontainers`, loaded on the first operation, so
 * importing this package loads nothing and starting nothing happens until a resource asks.
 *
 * @returns A {@link ContainerPlugin}: a container runtime that `luqu.use` recognizes.
 * @throws At the first operation, if `testcontainers` is not installed.
 * @remarks Ports publish on 127.0.0.1 only. The library offers no way to ask for that, so the
 * engine sets it through members of `GenericContainer` that are `protected`; the peer version is
 * pinned and a test fails if a newer one stops honouring it. Cancelling a start waits for the
 * library to finish and then removes whatever it created, found by a label of its own.
 * @example
 * ```ts
 * const lq = luqu.use(testcontainers()).bind('db', postgres());
 * ```
 */
export declare function testcontainers(): ContainerPlugin;
````

## dist/index.d.ts

```text
export { docker, testcontainers } from './engines/index.js';
export type { ContainerConnection, DockerOptions } from './engines/index.js';
export { checkResourceSpec, defineContainerResource, postgres, redis } from './resources/index.js';
export type { ContainerBuild, ContainerOverrides, ContainerResourceFactory, ContainerResourceSpec, PostgresOptions, RedisOptions, } from './resources/index.js';
```

## dist/resources/caches/redis.d.ts

````text
/** Options specific to Redis. */
export interface RedisOptions {
    /** Requires this password (`--requirepass`); by default the server is open on 127.0.0.1 for one session. */
    readonly password?: string;
}
/**
 * A Redis server in a container, ready when it answers `PING`.
 *
 * Needs the `containers` capability. Nothing is persisted beyond the session.
 *
 * @param options - `password`, plus the common overrides (`image`, `port`, `hostPort`, `env`,
 * `command`, `ready`); all optional.
 * @returns A resource with the outputs `url` (the password, if any, is URL-encoded), `host`, `port` and `address`.
 * @remarks A `command` override replaces the one that sets the password.
 * @example
 * ```ts
 * const lq = luqu.use(docker()).bind('cache', redis({ password: 's3cret' }));
 * ```
 */
export declare const redis: import("../index.js").ContainerResourceFactory<RedisOptions, "url">;
````

## dist/resources/conformance.d.ts

````text
import type { ContainerResourceSpec } from './define.js';
/**
 * The rules every container resource must follow, as a list of violations (empty when it conforms).
 *
 * Checks that the name and default image are well formed (the image tag pinned, never `latest`), that
 * `build` is pure and works without options, that readiness is declared, that the outputs match the
 * `expose` functions and return text, and that every override of {@link ContainerOverrides} is honoured
 * with one merge rule. It starts nothing and needs no Docker.
 *
 * @param spec - The technology under test, usually the `spec` of a resource factory.
 * @returns One message per violated rule.
 * @example
 * ```ts
 * expect(checkResourceSpec(redis.spec)).toEqual([]);
 * ```
 */
export declare function checkResourceSpec<Options, const Extra extends string>(spec: ContainerResourceSpec<Options, Extra>): readonly string[];
````

## dist/resources/databases/postgres.d.ts

````text
/** Options specific to PostgreSQL. */
export interface PostgresOptions {
    /** Defaults to `app`. */
    readonly database?: string;
    /** Defaults to `postgres`. */
    readonly user?: string;
    /** Defaults to `luqu`: the container only listens on 127.0.0.1 and lives for one session. */
    readonly password?: string;
    /** Command applying migrations on the host with the connection URL in `DATABASE_URL`. */
    readonly migrate?: readonly string[];
}
/**
 * A PostgreSQL server in a container, ready when it accepts TCP connections.
 *
 * @remarks Needs the `containers` capability. Data lives and dies with the session. Migrations
 * run only during explicit introspection, not when starting the resource.
 *
 * @param options - Database credentials, migration command and common container overrides.
 * @returns A resource with the outputs `url` (credentials are URL-encoded), `host`, `port` and `address`.
 * @throws If container options are invalid.
 * @example
 * ```ts
 * const lq = luqu.use(docker()).bind('db', postgres({ image: 'postgres:16', database: 'shop' }));
 * await using env = await lq.start(['db']);
 * env.db.url; // postgres://postgres:luqu@127.0.0.1:49153/shop
 * ```
 */
export declare const postgres: import("../index.js").ContainerResourceFactory<PostgresOptions, "url">;
````

## dist/resources/define.d.ts

````text
import type { Address, ContainerOptions, ContainerOutputs, DatabaseClient, DatabaseSchema, Ref, Resource } from '@luqu/runtime';
/**
 * Options every container resource accepts next to its own; what the user passes wins over the
 * defaults of the technology.
 *
 * @remarks Only `ready.timeoutMs` can be changed: the readiness probe itself belongs to the technology.
 */
export interface ContainerOverrides {
    /** Image to run instead of the default one. */
    readonly image?: string;
    /** Port the server listens on inside the image, when it is not the default one. */
    readonly port?: number;
    /**
     * Host port to publish `port` on. By default a free one is chosen, which is what lets sessions
     * run in parallel; a fixed port collides when two sessions start at once.
     */
    readonly hostPort?: number;
    /** Extra environment, merged over the technology's; the user's value wins for a repeated key. */
    readonly env?: Readonly<Record<string, string | Ref>>;
    /** Replaces the command of the image (and any command the technology sets). */
    readonly command?: readonly string[];
    /** Longer or shorter wait for the server to become ready. */
    readonly ready?: {
        readonly timeoutMs?: number;
    };
}
/** What a technology contributes to its container: environment, command, readiness and outputs. */
export interface ContainerBuild<Extra extends string> {
    readonly env?: Readonly<Record<string, string>>;
    readonly command?: readonly string[];
    /** Command run on the host with DATABASE_URL before schema introspection. */
    readonly migrate?: readonly string[];
    /** Mandatory: a resource is never handed to a test before it answers. */
    readonly ready: {
        readonly exec: readonly string[];
        readonly timeoutMs?: number;
    };
    /** One function per extra output, from the published address. */
    readonly expose: Readonly<Record<Extra, (address: Address) => string>>;
}
/**
 * The contract of a containerized technology: its defaults and a pure function from its own options.
 *
 * @typeParam Options - The options specific to the technology, all of them optional.
 * @typeParam Extra - Names of the extra outputs (for example `url`).
 */
export interface ContainerResourceSpec<Options, Extra extends string> {
    /** Stable lowercase name, unique in the catalog. */
    readonly name: string;
    /** Image used unless the user overrides it; its tag must be pinned, never `latest`. */
    readonly defaultImage: string;
    /** Port the server listens on inside the image, unless the user overrides it. */
    readonly defaultPort: number;
    /** Names of the extra outputs; must match the keys of `build().expose`. */
    readonly outputs: readonly Extra[];
    /** Pure and deterministic: no I/O, the same result for the same options. */
    build(options?: Options): ContainerBuild<Extra>;
    /** Reads the schema from the acquired resource outputs. */
    introspect?(outputs: Readonly<Record<string, string>>, signal: AbortSignal): Promise<DatabaseSchema>;
    /**
     * Opens typed read access to the acquired resource.
     *
     * @param outputs - The acquired resource outputs.
     * @param schema - The generated database schema.
     * @returns A client owned by the resource scope.
     */
    client?<S extends DatabaseSchema>(outputs: Readonly<Record<string, string>>, schema: S): Promise<DatabaseClient<S>>;
}
/** The function `defineContainerResource` returns: call it to describe the resource. */
export type ContainerResourceFactory<Options, Extra extends string> = ((options?: Options & ContainerOverrides) => Resource<ContainerOutputs<Extra>>) & {
    readonly spec: ContainerResourceSpec<Options, Extra>;
};
/**
 * Applies the user's overrides over what the technology built: the single merge rule of every
 * container resource. Used by the factory and by `checkResourceSpec`.
 *
 * @param spec - The technology.
 * @param over - What the user passed.
 * @param own - What `spec.build` returned for the same options.
 * @returns The options of the container to describe.
 */
export declare function compose<Options, const Extra extends string>(spec: ContainerResourceSpec<Options, Extra>, over: ContainerOverrides, own: ContainerBuild<Extra>): ContainerOptions<Extra>;
/**
 * Turns the spec of a technology into a resource factory that also accepts {@link ContainerOverrides}.
 *
 * @typeParam Options - The options specific to the technology.
 * @typeParam Extra - Names of the extra outputs.
 * @param spec - The technology: defaults, outputs and a pure `build`.
 * @returns A function from options to a `Resource`, carrying `spec` so conformance checks can read it.
 * @throws When an output is named `host`, `port` or `address` (reserved).
 * @remarks Merge rule, one for every technology: the user's value replaces the default; `env`
 * merges key by key. Run `checkResourceSpec` on every new spec.
 * @example
 * ```ts
 * export const redis = defineContainerResource({
 *   name: 'redis',
 *   defaultImage: 'redis:7',
 *   defaultPort: 6379,
 *   outputs: ['url'],
 *   build: () => ({
 *     ready: { exec: ['redis-cli', 'ping'] },
 *     expose: { url: ({ host, port }) => `redis://${host}:${port}` },
 *   }),
 * });
 * luqu.bind('cache', redis({ image: 'redis:7.2', hostPort: 6380 }));
 * ```
 */
export declare function defineContainerResource<Options, const Extra extends string>(spec: ContainerResourceSpec<Options, Extra>): ContainerResourceFactory<Options, Extra>;
````

## dist/resources/index.d.ts

```text
export { defineContainerResource } from './define.js';
export type { ContainerBuild, ContainerOverrides, ContainerResourceFactory, ContainerResourceSpec, } from './define.js';
export { checkResourceSpec } from './conformance.js';
export { redis } from './caches/redis.js';
export type { RedisOptions } from './caches/redis.js';
export { postgres } from './databases/postgres.js';
export type { PostgresOptions } from './databases/postgres.js';
```
