/** What to run: one container, described independently of the platform that runs it. */
export interface ContainerSpec {
  readonly image: string;
  /** Environment variables. They often hold secrets: adapters never put them in errors. */
  readonly env?: Readonly<Record<string, string>>;
  /** Container ports to publish on 127.0.0.1, each on a free host port chosen by the platform. */
  readonly ports: readonly number[];
  /** Overrides the image command. */
  readonly command?: readonly string[];
  /** Labels set on the container; they let leftovers be found and removed later. */
  readonly labels: Readonly<Record<string, string>>;
}

/** A started container. */
export interface RunningContainer {
  readonly id: string;
  /** Where published ports are reachable from the test process. */
  readonly host: string;
  /** Container port to the host port it was published on. */
  readonly ports: Readonly<Record<number, number>>;
  /** Runs a command inside the container and waits for it. */
  exec(
    command: readonly string[],
    signal: AbortSignal,
  ): Promise<{ exitCode: number; stdout: string }>;
  /** Everything the container wrote to stdout and stderr so far. */
  logs(): Promise<string>;
  /** Stops and removes the container. Removing a container that is already gone succeeds. */
  remove(signal: AbortSignal): Promise<void>;
}

/** The port every container platform implements; resources only ever see this. */
export interface ContainerRuntime {
  /**
   * Pulls the image if needed, then creates and starts a container.
   *
   * @param spec - What to run.
   * @param signal - Aborting it cancels the start and removes whatever was created.
   * @returns The running container.
   * @throws If the container cannot be started; the container is removed first.
   */
  run(spec: ContainerSpec, signal: AbortSignal): Promise<RunningContainer>;
  /** Lists container IDs matching the exact label, including stopped containers. */
  listByLabel(label: { readonly key: string; readonly value: string }): Promise<readonly string[]>;
}

export interface ContainerConformanceOptions {
  /** An image that provides `httpd` and `sleep`, such as busybox; default `busybox:1.36`. */
  readonly image?: string;
}

/** One check of the conformance suite. */
export interface ContainerConformanceCheck {
  readonly name: string;
  /** Rejects when the runtime breaks the contract. */
  run(): Promise<void>;
}

/**
 * A container runtime that a project registers as the `containers` capability.
 *
 * It is still a {@link ContainerRuntime}, so it can also be used directly.
 */
export type ContainerPlugin = ContainerRuntime & { readonly capability: 'containers' };
