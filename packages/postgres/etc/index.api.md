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

```text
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
export declare function postgres(options?: PostgresOptions): import("@luqu/runtime").Resource<import("@luqu/runtime").ContainerOutputs<"url">, unknown>;
```
