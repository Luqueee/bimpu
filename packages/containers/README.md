# @luqu/containers

Everything that runs in a container for Luqu: the container platform adapters and the resources built on them, such as `postgres()`.

`docker()` returns a `ContainerRuntime` (the port of `@luqu/runtime`). `docker()` returns a `ContainerRuntime` (the port of `@luqu/runtime`); `via` chooses how Luqu talks to Docker:

```ts
import { docker } from '@luqu/containers';

docker(); // via: 'cli', runs the `docker` binary, no dependencies
docker({ via: 'cli', binary: '/usr/local/bin/docker' });
docker({ via: 'api', connection: { socketPath: '/var/run/docker.sock' } }); // needs `dockerode`
```

```ts
import { docker, postgres } from '@luqu/containers';

const lq = luqu.use(docker()).bind('db', postgres()); // outputs: url, host, port, address
```

Every container resource takes its own options plus the common overrides, and what you pass wins over the defaults of the technology:

```ts
postgres({
  database: 'shop',
  image: 'postgres:16',
  port: 5433,
  hostPort: 40000,
  env: { EXTRA: '1' },
  ready: { timeoutMs: 120_000 },
});
```

`hostPort` pins the port on your machine. By default a free one is chosen, which lets sessions run in parallel; a pinned port collides when two sessions start at once.

## Adding a technology

A technology is one file in `src/resources/<category>/`, written with `defineContainerResource` and exported from `src/resources/index.ts`. It declares `name`, `defaultImage` (tag pinned, never `latest`), `defaultPort`, `outputs` and a pure `build` that returns its environment, readiness probe and output functions. The catalog test runs `checkResourceSpec` on every resource, so a new one is checked without writing a test for the rules; add only a test of its own behavior. Third parties can write a resource outside this repository with the same contract and the same check.

Defaults of `postgres()`: image `postgres:17`, user `postgres`, database `app`, password `luqu` (the container only listens on 127.0.0.1 and lives for one session).

`dockerode` is an optional peer dependency, loaded on the first operation of `via: 'api'`. Importing this package loads nothing. See ADR 0011.
