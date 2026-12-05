import type { ContainerRuntime } from '../containers';
import type { SchemaSource } from './schema';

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
  acquire(
    config: Config,
    inputs: Readonly<Record<string, string>>,
    context: AcquireContext,
  ): Promise<Lease<Outputs>>;
}

/**
 * A description of something an environment needs: an immutable value, not a running thing.
 *
 * @typeParam Outputs - The outputs dependents can reference.
 * @typeParam Config - The provider-specific configuration.
 */
export interface Resource<
  Outputs extends Record<string, string> = Record<string, string>,
  Config = unknown,
> {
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
  readonly resource: { readonly kind: string };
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
