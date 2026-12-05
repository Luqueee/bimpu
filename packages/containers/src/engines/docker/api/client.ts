import type { ContainerSpec } from '@luqu/runtime';

export interface DockerClient {
  imageExists(image: string): Promise<boolean>;
  pull(image: string, signal: AbortSignal): Promise<void>;
  create(spec: ContainerSpec, name: string): Promise<string>;
  start(id: string): Promise<void>;
  ports(id: string, ports: readonly number[]): Promise<Readonly<Record<number, number>>>;
  exec(
    id: string,
    command: readonly string[],
    signal: AbortSignal,
  ): Promise<{ readonly exitCode: number; readonly stdout: string }>;
  logs(id: string): Promise<string>;
  remove(id: string): Promise<void>;
  listByLabel(label: { readonly key: string; readonly value: string }): Promise<readonly string[]>;
}
