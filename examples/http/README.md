# http

A service tested through a manual contract, with no code generation.

- `luqu.config.ts` holds everything but the tests: the contract (Standard Schema validators written by hand here; use Zod or any other library), the service, and a typed client bound as a value of the `test` scope that needs the service, so it receives its address.
- `users.test.ts` binds Vitest with `testFor` and calls the operations. `client.call` returns validated data; `client.result` keeps a declared failure as data.
- The service is `../servers/users.ts`.

```sh
bun run build   # at the repository root, once
bunx luqu test
```
