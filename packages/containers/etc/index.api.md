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
    readonly socketPath?: string;
    readonly host?: string;
    readonly port?: number;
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

```text
import type { ContainerRuntime } from '@luqu/runtime';
import type { DockerOptions } from './options.js';
/** Container runtime for Docker; the `luqu` object will register it as the `containers` capability. */
export declare function docker(options?: DockerOptions): ContainerRuntime;
```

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
    readonly binary?: string;
}
/** Docker Engine API through a socket; needs the optional `dockerode` peer. */
interface ApiOptions {
    readonly via: 'api';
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
