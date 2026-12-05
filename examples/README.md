# Examples

Each project is a `luqu.config.ts` (the resources) plus a test file (which binds Vitest with `testFor`; the config cannot, because `luqu test` loads it outside a test runner); the services they start live in [servers](servers), written in TypeScript only for convenience. They use the public API only (`luqu`, `luqu/vitest`, `@luqu/http`, `@luqu/postgres`, `@luqu/containers`).

| Example                  | Shows                                                                                           | Needs  |
| ------------------------ | ----------------------------------------------------------------------------------------------- | ------ |
| [object](object)         | `luqu.bind`, a borrowed resource, a service that reads it, a value built per test, `testFor`    | Node   |
| [http](http)             | A manual HTTP contract (Standard Schema) and a typed client bound as a per-test value           | Node   |
| [containers](containers) | A real Postgres started by `docker()`, shared by the service and the tests, released at the end | Docker |

From the repository root, build once and run one of them:

```sh
bun install --frozen-lockfile
bun run build
cd examples/object
bunx luqu test
```

`object` and `http` run in CI (`tests/projects/examples`). `containers` pulls `postgres:17` and is run by hand.

Running a test file with plain `bunx vitest` fails on purpose: the resources are acquired by `luqu test`, which hands them to the Vitest workers. The workspace test script excludes this folder for that reason.
