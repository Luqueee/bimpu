# @luqu/postgres

A PostgreSQL resource for Luqu environments: a container started for the session, removed afterwards, and ready when the server accepts TCP connections.

```ts
import { withSession } from '@luqu/runtime';
import { docker } from '@luqu/containers';
import { postgres } from '@luqu/postgres';

await withSession({ db: postgres() }, async ({ outputs }) => outputs.db?.url, {
  capabilities: { containers: docker() },
});
```

Outputs: `url`, `host`, `port` and `address`. Defaults: image `postgres:17`, user `postgres`, database `app`, password `luqu` (the container only listens on 127.0.0.1 and lives for one session).
