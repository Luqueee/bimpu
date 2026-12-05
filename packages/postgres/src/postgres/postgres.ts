import { container } from '@luqu/runtime';

export interface PostgresOptions {
  /** Defaults to `postgres:17`. */
  readonly image?: string;
  /** Defaults to `app`. */
  readonly database?: string;
  /** Defaults to `postgres`. */
  readonly user?: string;
  /** Defaults to `luqu`: the container only listens on 127.0.0.1 and lives for one session. */
  readonly password?: string;
}

/**
 * A PostgreSQL server in a container, ready when it accepts TCP connections.
 *
 * Needs the `containers` capability, like any container resource. The data lives and dies with
 * the session. Migrations are not applied here.
 *
 * @param options - Image, database, user and password; all optional.
 * @returns A resource with the outputs `url` (credentials are URL-encoded), `host`, `port` and `address`.
 * @example
 * ```ts
 * const lq = luqu.use(docker()).bind('db', postgres({ image: 'postgres:16', database: 'shop' }));
 * await using env = await lq.start(['db']);
 * env.db.url; // postgres://postgres:luqu@127.0.0.1:49153/shop
 * ```
 */
export function postgres(options: PostgresOptions = {}) {
  const { image = 'postgres:17', database = 'app', user = 'postgres', password = 'luqu' } = options;
  const [u, p, d] = [user, password, database].map(encodeURIComponent);
  return container({
    image,
    port: 5432,
    env: { POSTGRES_USER: user, POSTGRES_PASSWORD: password, POSTGRES_DB: database },
    // -h forces TCP: the temporary server of the image's init phase only listens on a socket.
    ready: {
      exec: ['pg_isready', '-h', '127.0.0.1', '-U', user, '-d', database],
      timeoutMs: 60_000,
    },
    expose: { url: ({ host, port }) => `postgres://${u}:${p}@${host}:${port}/${d}` },
  });
}
