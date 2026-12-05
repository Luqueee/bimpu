import type { ContainerRuntime } from '@luqu/runtime';
import type { docker, ContainerConnection, DockerOptions } from '@luqu/containers';

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;

export type ContainersExports = [typeof docker, ContainerConnection];
export const dockerOptions: Same<Parameters<typeof docker>[0], DockerOptions | undefined> = true;
export const dockerRuntime: Same<ReturnType<typeof docker>, ContainerRuntime> = true;
