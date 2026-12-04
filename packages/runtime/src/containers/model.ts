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
  exec(
    command: readonly string[],
    signal: AbortSignal,
  ): Promise<{ exitCode: number; stdout: string }>;
  logs(): Promise<string>;
  remove(signal: AbortSignal): Promise<void>;
}

export interface ContainerRuntime {
  run(spec: ContainerSpec, signal: AbortSignal): Promise<RunningContainer>;
  /** Lists container IDs matching the exact label, including stopped containers. */
  listByLabel(label: { readonly key: string; readonly value: string }): Promise<readonly string[]>;
}

export interface ContainerConformanceOptions {
  readonly image?: string;
}

export interface ContainerConformanceCheck {
  readonly name: string;
  run(): Promise<void>;
}
