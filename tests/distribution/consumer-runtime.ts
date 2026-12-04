import type {
  createDockerRuntime,
  plan,
  ref,
  runContainerConformance,
  withSession,
  AcquireContext,
  ContainerConformanceCheck,
  ContainerConformanceOptions,
  ContainerRuntime,
  ContainerSpec,
  CycleError,
  DockerRuntimeOptions,
  Environment,
  Lease,
  Provider,
  Ref,
  Resource,
  ResourceError,
  RunningContainer,
  Session,
  SessionOptions,
} from '@luqu/runtime';

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;

export type RuntimeExports = [
  typeof plan,
  typeof ref,
  typeof withSession,
  typeof runContainerConformance,
  typeof createDockerRuntime,
  AcquireContext,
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
export const dockerOptions: Same<
  Parameters<typeof createDockerRuntime>[0],
  DockerRuntimeOptions | undefined
> = true;
export const dockerRuntime: Same<ReturnType<typeof createDockerRuntime>, ContainerRuntime> = true;
export const sessionOptions: Same<
  NonNullable<Parameters<typeof withSession>[2]>,
  SessionOptions
> = true;
