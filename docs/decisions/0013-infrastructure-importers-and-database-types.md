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

1. **Explicit introspection.** `luqu introspect <name>` starts the database resource (owned), runs the migration command declared for it, reads the catalog (`information_schema` for PostgreSQL) and writes a versioned artifact (`.luqu/<name>/schema.json`) and its declarations (`schema.d.ts`). `--check` compares without writing. It is a separate command: **static generation and compilation never acquire infrastructure.**
2. **Generated surface is modest.** Row types per table and read helpers for assertions on persisted state: `get(primaryKey)`, `count(where)`, `find(where)` with equality filters. No ORM, no writes; seeding and fixtures are a separate, explicit declaration. The spec forbids claiming ORM-like behavior from migrations alone.
3. **Other sources.** Parsing migration SQL is rejected (the variety of real SQL makes it fragile). A declared schema file (a dump, Drizzle, Prisma) is an additional source for later.

## Out of scope

Kubernetes, Compose `build:`, `profiles`, `extends` and `include`, other databases than PostgreSQL in the first step, write access from generated helpers, remote execution.

## Risks

- Compose is large; the first subset stays small and documented.
- Inside Compose, services talk by service name; from the host, by the published port. The importer rewrites references it controls; a service started by Luqu outside Compose must receive the published address.
- A compose file can mount the host or ask for privileges. Mutating targets is forbidden by spec §7, so the default policy is restrictive and violations are diagnostics.
