# @luqu/containers

Container platform adapters for Luqu. `docker()` returns a `ContainerRuntime` (the port of `@luqu/runtime`); `via` chooses how Luqu talks to Docker:

```ts
import { docker } from '@luqu/containers';

docker(); // via: 'cli', runs the `docker` binary, no dependencies
docker({ via: 'cli', binary: '/usr/local/bin/docker' });
docker({ via: 'api', connection: { socketPath: '/var/run/docker.sock' } }); // needs `dockerode`
```

`dockerode` is an optional peer dependency, loaded on the first operation of `via: 'api'`. Importing this package loads nothing. See ADR 0011.
