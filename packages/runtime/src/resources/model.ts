import type { ContainerRuntime } from '../containers';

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
  acquire(
    config: Config,
    inputs: Readonly<Record<string, string>>,
    context: AcquireContext,
  ): Promise<Lease<Outputs>>;
}

export interface Resource<
  Outputs extends Record<string, string> = Record<string, string>,
  Config = unknown,
> {
  readonly kind: string;
  readonly provider: Provider<Config, Outputs>;
  readonly config: Config;
  readonly inputs: Readonly<Record<string, string | Ref>>;
}

export interface ResourceRef<K extends string = string> {
  readonly resource: { readonly kind: string };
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
