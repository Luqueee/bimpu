import { defineContainerResource } from '../define';

/** Options specific to Redis. */
export interface RedisOptions {
  /** Requires this password (`--requirepass`); by default the server is open on 127.0.0.1 for one session. */
  readonly password?: string;
}

/**
 * A Redis server in a container, ready when it answers `PING`.
 *
 * Needs the `containers` capability. Nothing is persisted beyond the session.
 *
 * @param options - `password`, plus the common overrides (`image`, `port`, `hostPort`, `env`,
 * `command`, `ready`); all optional.
 * @returns A resource with the outputs `url` (the password, if any, is URL-encoded), `host`, `port` and `address`.
 * @remarks A `command` override replaces the one that sets the password.
 * @example
 * ```ts
 * const lq = luqu.use(docker()).bind('cache', redis({ password: 's3cret' }));
 * ```
 */
export const redis = defineContainerResource({
  name: 'redis',
  defaultImage: 'redis:7',
  defaultPort: 6379,
  outputs: ['url'],
  build: ({ password }: RedisOptions = {}) => {
    const auth = password === undefined ? [] : ['-a', password, '--no-auth-warning'];
    const login = password === undefined ? '' : `:${encodeURIComponent(password)}@`;
    return {
      ...(password === undefined ? {} : { command: ['redis-server', '--requirepass', password] }),
      ready: { exec: ['redis-cli', '-h', '127.0.0.1', ...auth, 'ping'], timeoutMs: 30_000 },
      expose: { url: ({ host, port }) => `redis://${login}${host}:${port}` },
    };
  },
});
