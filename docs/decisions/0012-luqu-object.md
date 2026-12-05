# 0012 — The `luqu` object: composition, scopes and runner independence

Status: accepted by the maintainer in discussion on 2026-12-05; implementation follows the order below, each step in its own pull request.

## Context

The spec fixes `luqu.config.ts` as the composition root (§4.3) and an explicit, scoped capability registry (§9). The resource engine of ADR 0010 exists, but users still compose a project with the narrower `defineTestConfig`. Teams also need to describe infrastructure in different ways (code, an existing Docker Compose file, endpoints that already exist) and to run the same tests from different runners.

Precedents reviewed: Playwright `test.extend` and Vitest `test.extend` (an immutable, typed chain of fixtures), Fastify `decorate` (attach at composition time, duplicate names in the same context throw, dependencies are checked before boot, shared mutable request objects are forbidden), Testcontainers and Tilt (Compose delegated to the real `docker compose`), .NET Aspire (code-first model, references by object, tests that start the application as separate processes and cannot substitute services inside them).

## Decision

### The object

`luqu` is exported by the `luqu` package. It is an **immutable root**: every method returns a new, more specific value and nothing is ever mutated, so importing `luqu` registers nothing globally.

```ts
import { luqu, ref, service } from 'luqu';

export default luqu
  .use(docker()) // capability: where containers run
  .bind('db', postgres({ image: 'postgres:17' }))
  .bind('api', ({ db }) =>
    // `db` is a typed handle
    service({
      run: { command: ['./bin/api'], port: 8080 },
      ready: { path: '/health' },
      env: { DATABASE_URL: ref(db, 'url') },
    }),
  )
  .bind('clock', () => fixedClock('2026-01-01'), { scope: 'test' });
```

| Method                             | Meaning                                                                                                                                                                  |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `use(plugin)`                      | Registers a capability or importer (`docker()`, `compose(...)`). Explicit, never an import-time effect.                                                                  |
| `bind(name, definition, options?)` | Declares a named resource or value. `definition` is a resource or a factory that receives the handles bound so far. `options.scope` is `'session' \| 'suite' \| 'test'`. |
| `with(overrides)`                  | Returns a child that explicitly redefines names (for another environment or a suite). The parent is unchanged.                                                           |
| `start(names, options?)`           | Acquires the named bindings and their transitive prerequisites and returns typed handles; `await using` releases them in reverse order.                                  |
| `scope(kind)`                      | Opens a scope (below). It is the only thing a test-runner integration needs.                                                                                             |

The type of each step accumulates the bindings (`Luqu<{ db: …; api: … }>`), so `start(['api', 'db'])` returns exactly those handles, an unknown name does not compile, and `ref(db, 'urll')` does not compile either.

### Rules

1. **Names are unique per scope.** `bind` or `use` of a name or capability that already exists in the same scope is an error at composition time. A child created by `with` may redefine it explicitly; dependents re-point automatically because references are by binding (ADR 0010 amendment). There is no implicit merge and no sealing step: immutability makes both unnecessary.
2. **Dependencies are explicit.** Dependencies are the `ref` calls inside a definition. They are never inferred from the source of a function (spec §7.1).
3. **Values that change per test are factories.** A direct value is accepted only if it is immutable. A factory runs once per instance of its scope. Shared mutable objects are the failure Fastify forbids for requests and replies.
4. **Where a binding lives.** A binding lives in the test process. Infrastructure resources are acquired by the session scope. To influence a service (a clock, a feature flag) a test passes configuration through `env` or declares a fake service as a resource; it cannot substitute objects inside a running service (the same boundary Aspire documents).
5. **Capabilities.** The container platform is a capability registered with `use`; resources such as `postgres()` ask for it and fail at start with a clear message when none was registered (ADR 0011). Unsupported capabilities are reported, never replaced by a no-op (spec §9).

### Scopes and processes

Scope names are the spec's (§7.3): `session`, `suite` and `test`. In a runner with workers:

- The main process acquires the `session` scope (databases, services) and passes only the **serializable outputs** (URLs and similar) to the workers, as `luqu test` does today with `provide`.
- `suite` and `test` scopes are created **inside the worker**, which re-imports `luqu.config.ts` and rebuilds its handles (generated clients, database helpers). Factories therefore never cross a process boundary.

### Runner independence

The core never imports a test runner. A runner integration opens scopes at the right moment and closes them; that is its whole contract.

```ts
// integration sketch
beforeAll(async () => {
  suite = await lq.scope('suite');
});
afterAll(() => suite.close());
// per test:  const t = await suite.scope('test', names);  …  await t.close();
```

- `luqu/vitest` is the first integration (an optional peer; `{ use: ['api', 'db'] }`). It is rewritten on scopes.
- An integration for `node:test` is the **acceptance criterion** of this design: the same test must run on both without a change in the core. Others (Bun test, Jest) follow demand.
- The same API is available from code, with no CLI and no runner: `await using env = await lq.start(['api', 'db'])`.

### Three ways to define the same infrastructure

Code, Compose (ADR 0013) and existing endpoints are three front ends that produce the same environment description. Existing infrastructure is a borrowed resource (`external({ url })`) that Luqu never starts, resets or deletes. A conformance test must show that equivalent code and Compose definitions produce the same plan.

### Packages

Resource factories live in per-technology packages, as the spec requires (§4.1): `@luqu/postgres`, later others. The generic `container`, `external` and `service` (a local HTTP process) resources live in `@luqu/runtime`: `@luqu/http` is the HTTP client adapter and its profile cannot depend on the engine, so `http.service` was not kept; attaching a contract to a service belongs to the `luqu` object step. `@luqu/containers` provides the container capability (ADR 0011) and `@luqu/compose` the importer (ADR 0013). There is no umbrella package of resources.

### Migration

`defineTestConfig` and `defineProject` keep working as sugar over `luqu` until a separate deprecation decision. The example in spec §4.3 is replaced by this shape.

## Order of work

1. `@luqu/containers` (`docker({ via })`).
2. Resources in code: `service`, `postgres`, `container`, `external`, and the by-binding references of ADR 0010.
3. The `luqu` object: `use`, `bind`, `with`, `start`, scopes.
4. `luqu/vitest` rewritten on scopes.
5. `luqu introspect` and database types (ADR 0013).
6. `compose()` and its generated types (ADR 0013).
7. `node:test` integration (acceptance of runner independence).

## Implementation notes

Step 2 (done): resources are plain values for `withSession`. The container platform reaches them as a capability: `withSession(env, use, { capabilities: { containers: docker() } })`, which is what `luqu.use(docker())` will fill in. `container({ image, port, env, ready, expose })` publishes the port on 127.0.0.1, is ready when `ready.exec` exits 0 (by default when the port accepts TCP), derives extra outputs with `expose`, and removes the container when the session ends; `external(outputs)` is borrowed; `service({ command, env, ready })` wraps the existing process provider; `postgres()` is a `container` with a connection `url`. Migrations are not part of `postgres()` yet. The `luqu` package will re-export `ref`, `service` and the resource factories when the object lands (step 3).

## Risks

- Accumulating generics can slow type checking when many bindings are chained: measure with a type test before freezing the API.
- Process boundary: handles for `suite` and `test` scopes must be reconstructible in a worker from the re-imported config; values that cannot be rebuilt there are rejected.
- Compose delegates lifecycle to the real `docker compose`, so per-resource control is limited to what the file expresses (ADR 0013).
