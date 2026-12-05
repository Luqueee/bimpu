# Public API: @luqu/postgres

<!-- Changes require maintainer review. -->

## dist/index.d.ts

```text
export { postgres } from './postgres/index.js';
export type { PostgresOptions } from './postgres/index.js';
```

## dist/postgres/index.d.ts

```text
export { postgres } from './postgres.js';
export type { PostgresOptions } from './postgres.js';
```

## dist/postgres/postgres.d.ts

````text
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
export declare function postgres(options?: PostgresOptions): import("@luqu/runtime").Resource<import("@luqu/runtime").ContainerOutputs<"url">, unknown>;
````
