# object

The smallest project built with the `luqu` object.

- `luqu.config.ts` declares what the tests need: a borrowed database (`external`), a service that reads its URL (`ref`), and a directory created for each test (`scope: 'test'`).
- `test.ts` binds Vitest to it with `testFor`.
- `users.test.ts` asks for what it needs with `use`; the callback receives exactly those bindings, typed.

```sh
bun run build   # at the repository root, once
bunx luqu test
```
