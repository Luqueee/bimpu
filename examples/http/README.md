# http

A service tested through a manual contract, with no code generation.

- `contract.ts` declares the operations with Standard Schema validators (written by hand here; use Zod or any other library).
- `luqu.config.ts` starts the service and binds a typed client as a value of the `test` scope; it needs the service, so it receives its address.
- `users.test.ts` calls the operations. `client.call` returns validated data; `client.result` keeps a declared failure as data.

```sh
bun run build   # at the repository root, once
bunx luqu test
```
