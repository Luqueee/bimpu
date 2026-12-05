import type { ContainerConnection } from './model';
import type { DockerClient } from './client';
import { adapt } from './adapter';
import { createRuntime } from './runtime';

/** Loads the optional Docker client only when the runtime is used. */
export function createApiRuntime(connection?: ContainerConnection) {
  let client: Promise<DockerClient> | undefined;
  return createRuntime(() => {
    client ??= import('dockerode')
      .catch((cause: unknown) => {
        throw new Error('Install "dockerode" to use docker({ via: \'api\' })', { cause });
      })
      .then(({ default: Docker }) => adapt(new Docker(connection)));
    return client;
  });
}
