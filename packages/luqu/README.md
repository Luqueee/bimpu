# luqu

The root entry keeps the core and contract APIs. Generated E2E clients are available through `luqu/vitest`; tests do not import generated modules or resolve service URLs.

## Run a project

Export `defineTestConfig({ projects: { ... } })` from `luqu.config.ts`. A project has Vitest `include` globs and named `services`. Each service declares:

- `source`: `{ kind: 'express', root, entry, operation: { id, path } }` or `{ kind: 'fiber' | 'gin', root, analyzer?, operations: [{ id, path, method? }] }`. Fiber and Gin use the installed platform helper by default; `analyzer` optionally selects a helper executable relative to the project root.
- `process`: `{ cwd, command: [executable, ...args], ready: { path, timeoutMs }, env? }`. The executable must listen on an ephemeral loopback port and print `LUQU_READY http://127.0.0.1:<port>`. Readiness is an HTTP success on `path`. An environment value such as `BILLING_URL: { service: 'billing' }` starts billing first and supplies its URL for this run.

Paths are relative to the project root (Express `entry` is relative to its source root). The config is trusted executable code. A project starts its local services once, not once per worker. Use direct server commands; Luqu does not own arbitrary process descendants.

Third-party frameworks can register a `SourceAdapter<PortableHttpContract>` in the config's `adapters` array. Use `defineSourceAdapter` from `@luqu/discovery` to validate source options, discover a contract and fingerprint its inputs; return `undefined` when caching is unsafe. Adapter packages can augment the `LuquSources` interface exported by `luqu` to type their source kind. Built-in kinds cannot be overridden.

Run `luqu generate checkout` to prepare types without starting services, or `luqu test checkout` to prepare and run the project. Omit the project name to process all configured projects in order. Commit `.luqu/*/clients.json` and `.luqu/*/clients.d.ts` and keep the discovery caches `.luqu/*/source-*.json` out of Git. Run `luqu generate --check [checkout]` in CI: it regenerates in memory, writes nothing and fails listing every generated file that is missing or out of date (including configured OpenAPI files). Include `.luqu/*/clients.d.ts` in your `tsconfig.json` so the editor reads generated types.

Every command is also available from code through `luqu/cli`: `generateProjects`, `checkProjects` (returns the stale files per project instead of failing) and `testProjects`, each taking `{ cwd?, project?, signal? }`.

```ts
import { project } from 'luqu/vitest';

const { test } = project('checkout');

test('creates an order', async ({ clients }) => {
  const result = await clients.orders.create({ body: { email: 'alex@example.com' } });
  if (result.status !== 201) throw new Error('Order was not created');
});
```

Declared statuses are typed results; unexpected statuses and invalid payloads reject. This slice runs local process projects only. Fiber and Gin analysis on a cache miss requires a Go 1.25 toolchain, even when using a prebuilt helper.
