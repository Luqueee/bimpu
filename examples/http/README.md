# http

A service tested through a manual contract, with no code generation.

- `luqu.config.ts` holds everything but the tests: the contract (Standard Schema validators written by hand here; use Zod or any other library) and the service, bound with `{ contract }` so the test receives `api.client`, aimed at the service and typed by the contract.
- `users.test.ts` binds Vitest with `testFor` and calls the operations. `client.call` returns validated data; `client.result` keeps a declared failure as data.
- The service is `../servers/users.ts`.

```sh
bun run build   # at the repository root, once
bunx luqu test
```
