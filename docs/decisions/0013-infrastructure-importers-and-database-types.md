# 0013 — Infrastructure importers and database types

Status: accepted by the maintainer in discussion on 2026-12-05; implemented after the `luqu` object (ADR 0012, steps 5 and 6).

## Context

Infrastructure is often already described in a `docker-compose.yml`, and tests need typed access to databases. A Compose file says which services exist, their images, ports, environment, `depends_on` and healthchecks. It says nothing about the **schema** of a database or the **HTTP contract** of a service, so Compose alone cannot produce clients. Two separate sources are needed: Compose for topology, and a schema source for data.

Precedents: Testcontainers and Tilt run the real `docker compose` and merge files with Compose's own rules; Tilt accepts an inline fragment as an override. `kysely-codegen` and `supabase gen types` introspect a live database.

## Decision: `@luqu/compose`

`compose(files, options?)` is an importer registered with `luqu.use`. It is a hybrid: **static analysis for types and wiring, the real `docker compose` for execution.**

1. **Static analysis never acquires anything.** The YAML is parsed (no containers, no network). The result is the topology and a generated declaration file `.luqu/<name>/infra.d.ts` with the service names and their outputs, so `db` and `ref(db, 'url')` are typed. It is a versioned artifact like the generated clients; `luqu generate --check` fails when it is stale.
2. **Execution is delegated.** A session starts the stack with `docker compose` under the project name `luqu-<session>` and ends with `down -v`. Published ports are read with `docker compose port`. The stack is an owned resource; ownership is checked by the project label, not by name.
3. **Merging is Compose's.** Several files and inline fragments (`compose(['compose.yaml', { services: { db: { image: 'postgres:16' } } }])`) use Compose's own merge and `!override` / `!reset` rules. Luqu defines no merge of its own.
4. **Hints use `x-luqu`.** Compose extension fields carry what Compose cannot say (`schema` source of a database, discovery `source` of an HTTP service) in the same file.
5. **Readiness** is the service healthcheck; without one, a TCP check on the published ports. A Luqu readiness for an individual service is not available in this mode.
6. **Parallel sessions.** A pinned host port (`5432:5432`) collides across sessions. Luqu diagnoses it and may generate an override that publishes a random port (`ports: !override`).
7. **Supported subset (v1):** `image`, `ports`, `environment`, `depends_on` (with conditions), `healthcheck`, `command`, `labels`. Anything else produces an explicit diagnostic naming the service and the key (`build` without an image, `profiles`, `extends`, `network_mode: host`, `privileged`, host bind mounts, `secrets`, `configs`); it is never ignored. Variable interpolation reads only variables declared in the importer options or the project `.env`; an undefined variable is an error.
8. **Equivalence.** A fixture written in Compose and the same one written in code produce the same plan (conformance test).

`compose()` and the code front end are interchangeable and mixable (`luqu.use(compose(...)).bind('api', ({ db }) => ...)`).

## Decision: database types

1. **Explicit introspection.** `Luqu.introspect(name, { dir })` (and `luqu introspect <name>`, a thin wrapper) starts the database resource (owned), runs the migration command declared for it (`postgres({ migrate: [...] })`, with `DATABASE_URL` in its environment), reads the catalog and writes `<dir>/<name>/schema.ts`; `check: true` (`luqu introspect <name> --check`) compares without writing. It is a separate operation: **static generation and compilation never acquire infrastructure.**
2. **One generated file, a typed value.** `schema.ts` exports `schema`, a `const` object (tables, columns with a TypeScript-level type and nullability, primary keys). Being a value it serves the generator, the runtime helpers and the types: `Row<typeof schema.users>` is the row type. No separate JSON and declaration file: they would repeat the same information and drift.
3. **A resource that holds data says so.** The port is `Resource.schema` (`SchemaSource`: an optional `migrate` command and `introspect(outputs)`); the generator and `Luqu.introspect` know nothing about PostgreSQL. The PostgreSQL reader uses `pg`, an optional peer loaded on first use, and reads `information_schema`. Another database is one more value that implements the same port.
4. **Generated surface is modest.** Row types per table and read helpers for assertions on persisted state: `bind('db', postgres(), { schema })` gives the test a `client` with `get(table, key)`, `find(table, where?)` and `count(table, where?)`, equality filters only, typed by the generated `schema` (`SchemaSource.client`). Every row is checked against the schema, so a stale `schema.ts` fails with a message that says to introspect again. No ORM, no writes; `migrate` runs during introspection only, and applying migrations and seeding the test database stay the project's own, explicit declaration.
5. **Other sources.** Parsing migration SQL is rejected (the variety of real SQL makes it fragile). A declared schema file (a dump, Drizzle, Prisma) is an additional source for later.

## Out of scope

Kubernetes, Compose `build:`, `profiles`, `extends` and `include`, other databases than PostgreSQL in the first step, write access from generated helpers, remote execution.

## Risks

- Compose is large; the first subset stays small and documented.
- Inside Compose, services talk by service name; from the host, by the published port. The importer rewrites references it controls; a service started by Luqu outside Compose must receive the published address.
- A compose file can mount the host or ask for privileges. Mutating targets is forbidden by spec §7, so the default policy is restrictive and violations are diagnostics.
