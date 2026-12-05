import { Effect, Result } from 'effect';
import type { ContainerRuntime, ContainerSpec, RunningContainer } from '../containers';
import type { Lease, Provider, Ref, Resource } from '../resources';
import { tcpOpen, waitUntil } from './readiness';

/** Where a published container port is reachable from the test process. */
export interface Address {
  readonly host: string;
  readonly port: number;
}

export interface ContainerOptions<Extra extends string = string> {
  /** Image reference, pulled when it is not present. */
  readonly image: string;
  /** Container port to publish on 127.0.0.1; it becomes the `port` and `address` outputs. */
  readonly port?: number;
  /**
   * Host port for `port`; requires `port` to be set.
   *
   * @remarks Pinned ports collide when sessions run together; random ports avoid this.
   */
  readonly hostPort?: number;
  /** Environment of the container; values may be references to other resources. */
  readonly env?: Readonly<Record<string, string | Ref>>;
  /** Overrides the image command. */
  readonly command?: readonly string[];
  /** Ready when this command exits 0 inside the container; by default when `port` accepts TCP. */
  readonly ready?: { readonly exec: readonly string[]; readonly timeoutMs?: number };
  /** Extra outputs derived from the published address, such as a connection URL. */
  readonly expose?: Readonly<Record<Extra, (address: Address) => string>>;
}

/** The outputs of a container resource: the built-in ones plus the keys of `expose`. */
export type ContainerOutputs<Extra extends string = string> = {
  /** Where the published port is reachable. */
  readonly host: string;
  /** The published host port, as a string. */
  readonly port: string;
  /** `host:port`. */
  readonly address: string;
} & { readonly [K in Extra]: string };

const reserved = ['host', 'port', 'address'];

function lease(
  running: RunningContainer,
  options: ContainerOptions,
  address: Address | undefined,
  outputs: Record<string, string>,
) {
  const { ready } = options;
  const attempt = async (signal: AbortSignal) => {
    if (ready) {
      const result = await running.exec(ready.exec, signal);
      return result.exitCode === 0 || `exit code ${result.exitCode}`;
    }
    return address ? tcpOpen(address.host, address.port, signal) : true;
  };
  const result: Lease<Record<string, string>> = {
    outputs,
    async ready(signal) {
      const program = waitUntil(() => attempt(signal), {
        what: `Container ${options.image}`,
        timeoutMs: ready?.timeoutMs ?? 30_000,
      });
      const outcome = await Effect.runPromise(Effect.result(program), { signal }).catch(
        (error: unknown) => {
          if (signal.aborted) throw signal.reason;
          throw error;
        },
      );
      if (Result.isFailure(outcome)) throw outcome.failure;
    },
    async release(signal) {
      await running.remove(signal);
    },
  };
  return result;
}

function published(
  running: RunningContainer,
  options: ContainerOptions,
): Lease<Record<string, string>> {
  const { image, port, expose } = options;
  const mapped = port === undefined ? undefined : running.ports[port];
  if (port !== undefined && mapped === undefined)
    throw new Error(`Container ${image} did not publish port ${port}`);
  const address = mapped === undefined ? undefined : { host: running.host, port: mapped };
  const outputs: Record<string, string> = {
    host: running.host,
    port: String(mapped ?? ''),
    address: address ? `${address.host}:${address.port}` : '',
  };
  for (const [name, build] of Object.entries(expose ?? {})) {
    if (!address) throw new Error(`Container output "${name}" needs a published port`);
    outputs[name] = build(address);
  }
  return lease(running, options, address, outputs);
}

function startContainer(
  runtime: ContainerRuntime,
  spec: ContainerSpec,
  options: ContainerOptions,
  signal: AbortSignal,
) {
  let cleanupFailure: { cause: unknown } | undefined;
  let transferred = false;
  const program = Effect.scoped(
    Effect.gen(function* () {
      const running = yield* Effect.acquireRelease(
        Effect.tryPromise({ try: () => runtime.run(spec, signal), catch: (error) => error }),
        (container) =>
          transferred
            ? Effect.void
            : Effect.tryPromise({
                try: () => container.remove(AbortSignal.timeout(30_000)),
                catch: (error) => error,
              }).pipe(
                Effect.catch((cause) =>
                  Effect.sync(() => {
                    cleanupFailure = { cause };
                  }),
                ),
              ),
      );
      const result = yield* Effect.try({
        try: () => published(running, options),
        catch: (error) => error,
      });
      transferred = true;
      return result;
    }),
  );
  return Effect.gen(function* () {
    const outcome = yield* Effect.result(program);
    if (cleanupFailure) return yield* Effect.fail(cleanupFailure.cause);
    if (Result.isFailure(outcome)) return yield* Effect.fail(outcome.failure);
    return outcome.success;
  });
}

function provider(
  names: readonly string[],
  options: ContainerOptions,
): Provider<unknown, Record<string, string>> {
  return {
    kind: 'container',
    ownership: 'owned',
    outputs: names,
    async acquire(_config, inputs, context) {
      const runtime = context.capabilities.containers;
      if (!runtime)
        throw new Error(
          'No container platform is available: pass capabilities.containers (for example docker() from @luqu/containers)',
        );
      const { image, port, hostPort, command } = options;
      const program = startContainer(
        runtime,
        {
          image,
          env: inputs,
          ports: port === undefined ? [] : [port],
          ...(port !== undefined && hostPort !== undefined
            ? { hostPorts: { [port]: hostPort } }
            : {}),
          ...(command ? { command } : {}),
          labels: { 'luqu.session': context.session, 'luqu.resource': context.id },
        },
        options,
        context.signal,
      );
      let completed: { outcome: Result.Result<Lease<Record<string, string>>, unknown> } | undefined;
      const run = Effect.uninterruptible(
        Effect.gen(function* () {
          completed = { outcome: yield* Effect.result(program) };
        }),
      );
      await Effect.runPromise(run, { signal: context.signal }).catch((error: unknown) => {
        if (!completed) throw error;
      });
      if (!completed) throw new Error('Container acquisition did not produce a result');
      if (Result.isFailure(completed.outcome)) throw completed.outcome.failure;
      return completed.outcome.success;
    },
  };
}

/**
 * A container that Luqu starts for the session and removes afterwards.
 *
 * It needs the `containers` capability (`luqu.use(docker())`, or `capabilities.containers` in
 * `withSession`); without it the session fails with a message that says so. The container is
 * labelled with `luqu.session` and `luqu.resource`, and removed even when the session fails.
 *
 * @typeParam Extra - Names of the extra outputs declared in `expose`.
 * @param options - Image, published port, environment, readiness and derived outputs.
 * @returns A resource with the outputs `host`, `port`, `address` and one per `expose` key.
 * @throws If an `expose` key is reserved or `hostPort` is set without `port`.
 * @remarks Pinned host ports collide across concurrent sessions; the default random port does not.
 * @example
 * ```ts
 * const redis = container({
 *   image: 'redis:7',
 *   port: 6379,
 *   ready: { exec: ['redis-cli', 'ping'] },
 *   expose: { url: ({ host, port }) => `redis://${host}:${port}` },
 * });
 * ```
 */
export function container<const Extra extends string = never>(
  options: ContainerOptions<Extra>,
): Resource<ContainerOutputs<Extra>>;
export function container(options: ContainerOptions): Resource {
  if (options.hostPort !== undefined && options.port === undefined)
    throw new Error('hostPort requires port');
  const extra = Object.keys(options.expose ?? {});
  const clash = extra.find((name) => reserved.includes(name));
  if (clash) throw new Error(`Container output "${clash}" is reserved`);
  return {
    kind: 'container',
    provider: provider([...reserved, ...extra], options),
    config: options,
    inputs: options.env ?? {},
  };
}
