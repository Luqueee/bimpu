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
import type { Capabilities } from '../resources/index.js';
export interface Session {
    readonly id: string;
    readonly outputs: Readonly<Record<string, Record<string, string>>>;
}
export interface SessionOptions {
    readonly signal?: AbortSignal;
    readonly concurrency?: number;
    /** Platform services providers may use, such as the container runtime. */
    readonly capabilities?: Capabilities;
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
export { service, withEnvironment } from './processes/index.js';
export type { ServiceOptions, ServiceProcess } from './processes/index.js';
export { container, external } from './providers/index.js';
export type { Address, ContainerOptions, ContainerOutputs } from './providers/index.js';
export { handle, ref } from './resources/index.js';
export type { AcquireContext, BindingRef, Capabilities, Environment, Handle, Lease, Provider, Ref, Resource, ResourceRef, } from './resources/index.js';
export { CycleError, plan } from './graph/index.js';
export { ResourceError, withSession } from './execution/index.js';
export type { Session, SessionOptions } from './execution/index.js';
export { runContainerConformance } from './containers/index.js';
export type { ContainerConformanceCheck, ContainerConformanceOptions, ContainerRuntime, ContainerSpec, RunningContainer, } from './containers/index.js';
```

## dist/processes/environment.d.ts

```text
import type { ServiceProcess } from './model.js';
/** Run work once all owned services are ready, then release them in reverse startup order. */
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

## dist/processes/service.d.ts

```text
import type { Ref, Resource } from '../resources/index.js';
import type { ServiceProcess } from './model.js';
export interface ServiceOptions {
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
/** A local HTTP process that Luqu starts for the session and stops afterwards. */
export declare function service(options: ServiceOptions): Resource<{
    url: string;
}, ServiceProcess>;
```

## dist/providers/container.d.ts

```text
import type { Ref, Resource } from '../resources/index.js';
export interface Address {
    readonly host: string;
    readonly port: number;
}
export interface ContainerOptions<Extra extends string = string> {
    readonly image: string;
    /** Container port to publish on 127.0.0.1; it becomes the `port` and `address` outputs. */
    readonly port?: number;
    /** Environment of the container; values may be references to other resources. */
    readonly env?: Readonly<Record<string, string | Ref>>;
    readonly command?: readonly string[];
    /** Ready when this command exits 0 inside the container; by default when `port` accepts TCP. */
    readonly ready?: {
        readonly exec: readonly string[];
        readonly timeoutMs?: number;
    };
    /** Extra outputs derived from the published address, such as a connection URL. */
    readonly expose?: Readonly<Record<Extra, (address: Address) => string>>;
}
export type ContainerOutputs<Extra extends string = string> = {
    readonly host: string;
    readonly port: string;
    readonly address: string;
} & {
    readonly [K in Extra]: string;
};
/** A container that Luqu starts for the session and removes afterwards; needs the `containers` capability. */
export declare function container<const Extra extends string = never>(options: ContainerOptions<Extra>): Resource<ContainerOutputs<Extra>>;
```

## dist/providers/external.d.ts

```text
import type { Resource } from '../resources/index.js';
/** Infrastructure that already exists: Luqu reads its outputs and never starts, resets or removes it. */
export declare function external<const O extends Record<string, string>>(outputs: O): Resource<O, O>;
```

## dist/providers/index.d.ts

```text
export { container } from './container.js';
export type { Address, ContainerOptions, ContainerOutputs } from './container.js';
export { external } from './external.js';
```

## dist/resources/index.d.ts

```text
export { handle, ref, refTarget } from './reference.js';
export type { AcquireContext, BindingRef, Capabilities, Environment, Handle, Lease, Provider, Ref, Resource, ResourceRef, } from './model.js';
```

## dist/resources/model.d.ts

```text
import type { ContainerRuntime } from '../containers/index.js';
/** Platform services a provider may ask the session for; a missing one is reported by the provider that needs it. */
export interface Capabilities {
    readonly containers?: ContainerRuntime;
}
export interface AcquireContext {
    readonly id: string;
    readonly session: string;
    readonly signal: AbortSignal;
    readonly capabilities: Capabilities;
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
export interface ResourceRef<K extends string = string> {
    readonly resource: {
        readonly kind: string;
    };
    readonly output: K;
    readonly type: 'luqu.ref';
}
/** Points at an environment key, so a scoped redefinition of that key re-points the dependents. */
export interface BindingRef<K extends string = string> {
    readonly binding: string;
    readonly output: K;
    readonly type: 'luqu.ref';
}
export type Ref<K extends string = string> = ResourceRef<K> | BindingRef<K>;
/** Typed stand-in for the resource bound under `binding`; `Outputs` exists only for the type checker. */
export interface Handle<Outputs extends Record<string, string> = Record<string, string>> {
    readonly type: 'luqu.handle';
    readonly binding: string;
    readonly outputs?: Outputs;
}
export type Environment = Readonly<Record<string, Resource>>;
```

## dist/resources/reference.d.ts

```text
import type { Environment, Handle, Ref, Resource } from './model.js';
export declare function handle<O extends Record<string, string>>(binding: string): Handle<O>;
export declare function ref<O extends Record<string, string>, C, K extends keyof NoInfer<O> & string>(target: Resource<O, C> | Handle<O>, output: K): Ref<K>;
/** The environment key a reference points at, if the environment contains it. */
export declare function refTarget(input: Ref, ids: ReadonlyMap<object, string>, environment: Environment): string | undefined;
```
