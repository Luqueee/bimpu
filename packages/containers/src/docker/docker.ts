import type { ContainerPlugin, ContainerRuntime } from '@luqu/runtime';
import { createApiRuntime } from '../api';
import { createCliRuntime } from '../cli';
import type { DockerOptions } from './options';

function transport(options: DockerOptions): ContainerRuntime {
  const via: string | undefined = options.via; // widened: JavaScript callers can pass anything
  if (options.via === 'api') return createApiRuntime(options.connection);
  if (options.via === undefined || options.via === 'cli')
    return createCliRuntime(options.binary === undefined ? {} : { binary: options.binary });
  throw new Error(`Unsupported docker transport: ${String(via)}`);
}

/**
 * The container platform capability backed by Docker.
 *
 * Register it with `luqu.use(docker())`, or pass it as `capabilities.containers` to `withSession`.
 * Nothing is loaded or contacted until the first container is started.
 *
 * @param options - How to talk to Docker: `via: 'cli'` (default) runs the `docker` binary and uses
 * your `docker login` credentials; `via: 'api'` uses the Engine API and needs the optional peer
 * `dockerode`.
 * @returns A {@link ContainerPlugin}: a container runtime that `luqu.use` recognizes.
 * @throws If `via` names a transport that does not exist.
 * @example
 * ```ts
 * const lq = luqu.use(docker());                                   // CLI, no extra dependency
 * const viaApi = luqu.use(docker({ via: 'api', connection: { socketPath: '/var/run/docker.sock' } }));
 * ```
 */
export function docker(options: DockerOptions = {}): ContainerPlugin {
  const runtime = transport(options);
  return {
    capability: 'containers',
    run: (spec, signal) => runtime.run(spec, signal),
    listByLabel: (label) => runtime.listByLabel(label),
  };
}
