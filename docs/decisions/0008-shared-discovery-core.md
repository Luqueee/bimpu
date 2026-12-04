# 0008 — Shared discovery core

Status: accepted by the maintainer.

## Decision

The Express, Fastify and Fiber adapters repeated selection validation, route-pattern handling, contract assembly and the cache source-tree digest. The shared parts are extracted without touching the evidence engines (Express handler analysis, Fastify schema reading, the Go analyzer).

Package profiles decide where each piece lives: `@luqu/discovery` is `foundation` (no dependencies, so no portable contract types) and adapters may depend only on foundation and contracts packages.

1. **`@luqu/discovery/route`** (pure): `parseRoutePattern(pattern, { trailingSlash? })` accepts literal segments and `:name` parameters and returns `{ params, template }` (`/users/:id` becomes `/users/{id}`), or `undefined` for anything else.
2. **`@luqu/discovery/selection`** (pure): `httpMethods`, `DiscoveryMethod`, `OperationSelection` and `validateSelections` (identifier-shaped, non-reserved, unique ids; unique method and path pairs).
3. **`@luqu/discovery/fingerprint`** (node only): `sha256` and `treeDigest(path, { sourceFilter?, inspectSource? })`, the digest the three adapters computed separately. Each adapter keeps its own source filter and its own `inspectSource` rejection rule, so digests and rejections are unchanged.
4. **`@luqu/contracts/assembly`** (pure): `assembleHttpContract` builds the `PortableHttpContract` from neutral `DiscoveredOperation`s and enforces the ADR 0006 invariants once: unique operation ids, `{name}` placeholders matching required path parameters in order, no duplicate (name, location), no body on GET or DELETE, unique schema ids, response statuses 200 to 599 with at least one 2xx. Failures are `ContractAssemblyError`s naming the operation; each adapter rethrows its own error type with the same message. Adapters keep their own pointer naming, so contract ids do not change.

## Consequences

Deliberate tightenings: Fiber rejects 1xx response statuses (the client binder already did); duplicate schema ids always fail; Express validates its operation id like the other adapters and rejects repeated parameter names in any registered route, not only the selected one.

A third-party adapter can emit `DiscoveredOperation`s instead of assembling a portable contract by hand. `decodeContract` in `@luqu/codegen` still repeats part of these invariants; reusing the assembler's checks there is a follow-up. Moving the same cache digest into other languages' adapters is out of scope.
