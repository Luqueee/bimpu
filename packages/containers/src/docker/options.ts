import type { ContainerConnection } from '../api';

export type { ContainerConnection };

/** Default: runs the `docker` binary, no dependencies. */
interface CliOptions {
  readonly via?: 'cli';
  readonly binary?: string;
}

/** Docker Engine API through a socket; needs the optional `dockerode` peer. */
interface ApiOptions {
  readonly via: 'api';
  readonly connection?: ContainerConnection;
}

/** `via` chooses how Luqu talks to Docker; the platform is always Docker. */
export type DockerOptions = CliOptions | ApiOptions;
