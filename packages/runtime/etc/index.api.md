# Public API: @luqu/runtime

<!-- Changes require maintainer review. -->

## dist/containers/conformance.d.ts

```text
import type { ContainerConformanceCheck, ContainerConformanceOptions, ContainerRuntime } from './model.js';
export declare function runContainerConformance(runtime: ContainerRuntime, options?: ContainerConformanceOptions): readonly ContainerConformanceCheck[];
```

## dist/containers/index.d.ts

```text
export { runContainerConformance } from './conformance.js';
export type { ContainerConformanceCheck, ContainerConformanceOptions, ContainerRuntime, ContainerSpec, RunningContainer, } from './model.js';
```

## dist/containers/model.d.ts

```text
export interface ContainerSpec {
    readonly image: string;
    readonly env?: Readonly<Record<string, string>>;
    readonly ports: readonly number[];
    readonly command?: readonly string[];
    readonly labels: Readonly<Record<string, string>>;
}
export interface RunningContainer {
    readonly id: string;
    readonly host: string;
    readonly ports: Readonly<Record<number, number>>;
    exec(command: readonly string[], signal: AbortSignal): Promise<{
        exitCode: number;
        stdout: string;
    }>;
    logs(): Promise<string>;
    remove(signal: AbortSignal): Promise<void>;
}
export interface ContainerRuntime {
    run(spec: ContainerSpec, signal: AbortSignal): Promise<RunningContainer>;
    /** Lists container IDs matching the exact label, including stopped containers. */
    listByLabel(label: {
        readonly key: string;
        readonly value: string;
    }): Promise<readonly string[]>;
}
export interface ContainerConformanceOptions {
    readonly image?: string;
}
export interface ContainerConformanceCheck {
    readonly name: string;
    run(): Promise<void>;
}
```

## dist/docker/index.d.ts

```text
export { createDockerRuntime } from './runtime.js';
export type { DockerRuntimeOptions } from './runtime.js';
```

## dist/docker/runtime.d.ts

```text
import type { ContainerRuntime } from '../containers/index.js';
export interface DockerRuntimeOptions {
    readonly binary?: string;
}
export declare function createDockerRuntime(options?: DockerRuntimeOptions): ContainerRuntime;
```

## dist/execution/errors.d.ts

```text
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
export interface Session {
    readonly id: string;
    readonly outputs: Readonly<Record<string, Record<string, string>>>;
}
export interface SessionOptions {
    readonly signal?: AbortSignal;
    readonly concurrency?: number;
    /** Deadline for releasing resources, independent of failure or cancellation; default 30 000. */
    readonly cleanupTimeoutMs?: number;
}
```

## dist/execution/session.d.ts

```text
import type { Environment } from '../resources/index.js';
import type { Session, SessionOptions } from './model.js';
/** Provider causes are preserved verbatim; providers must not include secrets in errors. */
export declare function withSession<T>(environment: Environment, use: (session: Session) => Promise<T>, options?: SessionOptions): Promise<T>;
```

## dist/graph/errors.d.ts

```text
export declare class CycleError extends Error {
    constructor(path: readonly string[]);
}
```

## dist/graph/index.d.ts

```text
export { CycleError } from './errors.js';
export { plan } from './plan.js';
```

## dist/graph/plan.d.ts

```text
import type { Environment } from '../resources/index.js';
export declare function plan(environment: Environment): readonly (readonly string[])[];
```

## dist/index.d.ts

```text
export { withEnvironment } from './processes/index.js';
export type { ServiceProcess } from './processes/index.js';
export { ref } from './resources/index.js';
export type { AcquireContext, Environment, Lease, Provider, Ref, Resource } from './resources/index.js';
export { CycleError, plan } from './graph/index.js';
export { ResourceError, withSession } from './execution/index.js';
export type { Session, SessionOptions } from './execution/index.js';
export { runContainerConformance } from './containers/index.js';
export type { ContainerConformanceCheck, ContainerConformanceOptions, ContainerRuntime, ContainerSpec, RunningContainer, } from './containers/index.js';
export { createDockerRuntime } from './docker/index.js';
export type { DockerRuntimeOptions } from './docker/index.js';
```

## dist/processes/environment.d.ts

```text
import type { ServiceProcess } from './model.js';
/** Run work once all owned services are ready, then release them in reverse startup order. */
export declare function withEnvironment<TResult>(services: Readonly<Record<string, ServiceProcess>>, use: (urls: Readonly<Record<string, string>>) => Promise<TResult>, signal?: AbortSignal): Promise<TResult>;
```

## dist/processes/index.d.ts

```text
export { withEnvironment } from './environment.js';
export type { ServiceProcess } from './model.js';
```

## dist/processes/model.d.ts

```text
export interface ServiceProcess {
    readonly cwd: string;
    readonly command: readonly string[];
    readonly env?: Readonly<Record<string, string | {
        readonly service: string;
    }>>;
    readonly ready: {
        readonly path: string;
        readonly timeoutMs: number;
    };
}
```

## dist/resources/index.d.ts

```text
export { ref } from './reference.js';
export type { AcquireContext, Environment, Lease, Provider, Ref, Resource } from './model.js';
```

## dist/resources/model.d.ts

```text
export interface AcquireContext {
    readonly id: string;
    readonly session: string;
    readonly signal: AbortSignal;
}
export interface Lease<Outputs extends Record<string, string>> {
    readonly outputs: Outputs;
    readonly failed?: Promise<never>;
    ready(signal: AbortSignal): Promise<void>;
    release(signal: AbortSignal): Promise<void>;
}
export interface Provider<Config, Outputs extends Record<string, string>> {
    readonly kind: string;
    readonly ownership: 'owned' | 'borrowed';
    readonly outputs: readonly string[];
    acquire(config: Config, inputs: Readonly<Record<string, string>>, context: AcquireContext): Promise<Lease<Outputs>>;
}
export interface Resource<Outputs extends Record<string, string> = Record<string, string>, Config = unknown> {
    readonly kind: string;
    readonly provider: Provider<Config, Outputs>;
    readonly config: Config;
    readonly inputs: Readonly<Record<string, string | Ref>>;
}
export interface Ref<K extends string = string> {
    readonly resource: {
        readonly kind: string;
    };
    readonly output: K;
    readonly type: 'luqu.ref';
}
export type Environment = Readonly<Record<string, Resource>>;
```

## dist/resources/reference.d.ts

```text
import type { Ref, Resource } from './model.js';
export declare function ref<O extends Record<string, string>, C, K extends keyof NoInfer<O> & string>(resource: Resource<O, C>, output: K): Ref<K>;
```
