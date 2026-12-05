import type { ContainerConnection, DockerOptions, docker } from '@luqu/containers';
import type { PostgresOptions, postgres } from '@luqu/postgres';
import type {
  container,
  external,
  handle,
  plan,
  ref,
  runContainerConformance,
  service,
  withSession,
  AcquireContext,
  Address,
  BindingRef,
  Capabilities,
  ContainerOptions,
  ContainerRuntime,
  ContainerOutputs,
  ContainerConformanceCheck,
  ContainerConformanceOptions,
  ContainerSpec,
  CycleError,
  Environment,
  Handle,
  Lease,
  Provider,
  Ref,
  Resource,
  ResourceError,
  ResourceRef,
  RunningContainer,
  ServiceOptions,
  Session,
  SessionOptions,
} from '@luqu/runtime';

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;

export type RuntimeExports = [
  typeof plan,
  typeof ref,
  typeof withSession,
  typeof runContainerConformance,
  typeof handle,
  typeof container,
  typeof external,
  typeof service,
  AcquireContext,
  Address,
  BindingRef,
  Capabilities,
  ContainerOptions,
  ContainerOutputs,
  Handle,
  ResourceRef,
  ServiceOptions,
  ContainerConformanceCheck,
  ContainerConformanceOptions,
  ContainerSpec,
  CycleError,
  Lease<{ url: string }>,
  Provider<unknown, { url: string }>,
  Ref,
  Resource,
  ResourceError,
  RunningContainer,
  Session,
];
export const environment: Same<Parameters<typeof plan>[0], Environment> = true;
export const sessionOptions: Same<
  NonNullable<Parameters<typeof withSession>[2]>,
  SessionOptions
> = true;
export const outputs: Same<keyof ContainerOutputs<'url'>, 'host' | 'port' | 'address' | 'url'> =
  true;
export const byBinding: Same<
  ReturnType<typeof ref<{ url: string }, unknown, 'url'>>,
  Ref<'url'>
> = true;

export type ContainersExports = [typeof docker, ContainerConnection];
export const dockerOptions: Same<Parameters<typeof docker>[0], DockerOptions | undefined> = true;
export const dockerRuntime: Same<ReturnType<typeof docker>, ContainerRuntime> = true;

type OutputsOf<R> = R extends Resource<infer O, infer _Config> ? keyof O : never;
export type PostgresExports = [typeof postgres, PostgresOptions];
export const postgresOptions: Same<Parameters<typeof postgres>[0], PostgresOptions | undefined> =
  true;
export const postgresOutputs: Same<
  OutputsOf<ReturnType<typeof postgres>>,
  'host' | 'port' | 'address' | 'url'
> = true;
