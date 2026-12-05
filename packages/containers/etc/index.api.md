# Public API: @luqu/containers

<!-- Changes require maintainer review. -->

## dist/api/adapter.d.ts

```text
import type { ContainerConnection } from './model.js';
/** Loads the optional Docker client only when the runtime is used. */
export declare function createApiRuntime(connection?: ContainerConnection): import("@luqu/runtime").ContainerRuntime;
```

## dist/api/client.d.ts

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

## dist/api/index.d.ts

```text
export { createApiRuntime } from './adapter.js';
export { createRuntime } from './runtime.js';
export type { DockerClient } from './client.js';
export type { ContainerConnection } from './model.js';
```

## dist/api/model.d.ts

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

## dist/api/runtime.d.ts

```text
import type { ContainerRuntime } from '@luqu/runtime';
import type { DockerClient } from './client.js';
/** Injects a client for the runtime without connecting eagerly. */
export declare function createRuntime(load: () => Promise<DockerClient>): ContainerRuntime;
```

## dist/docker/docker.d.ts

````text
import type { ContainerPlugin } from '@luqu/runtime';
import type { DockerOptions } from './options.js';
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

## dist/docker/index.d.ts

```text
export { docker } from './docker.js';
export type { ContainerConnection, DockerOptions } from './options.js';
```

## dist/docker/options.d.ts

```text
import type { ContainerConnection } from '../api/index.js';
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

## dist/index.d.ts

```text
export { docker } from './docker/index.js';
export type { ContainerConnection, DockerOptions } from './docker/index.js';
```
