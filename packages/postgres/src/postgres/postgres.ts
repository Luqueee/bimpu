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

/** A PostgreSQL server in a container; outputs `url`, `host`, `port` and `address`. */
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
