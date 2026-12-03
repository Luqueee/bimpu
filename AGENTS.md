# Bimpu — Contributor Instructions

The canonical specification is `docs/specification/BIMPU-SPECIFICATION.md`. Read the relevant sections before modifying the repository. This file is a short operational guide; it does not override the specification, approved policy or accepted ADRs.

## Architecture

- Use Bun workspaces, TypeScript, Effect 4, Oxlint and Oxfmt according to the pinned repository configuration. Effect-first, not Effect-only.
- Keep features cohesive. Every type has an owner, every module a boundary, and every package an explicit public API.
- Follow the deny-by-default package and module dependency graph. Do not make the compiler/runtime depend on concrete adapters or each other.
- Compiler orchestration depends on importer and generator contracts, not concrete plugins; JSON Schema processors do not depend on HTTP contracts, and artifact management consumes plans rather than source formats or protocols. Effect execution is restricted to registered boundaries.
- Within a feature import implementation files directly; between features import authorized module entries; across packages import public package names/subpaths. Do not import your own barrel.
- Use extensionless relative TypeScript imports and re-exports, including directory entries without `/index`; preserve extensions for non-TypeScript assets. Build and verify Node-compatible ESM artifacts separately.
- Use explicit named exports and type-only imports/exports. Barrels contain re-exports only; no wildcard flattening, executable code or unapproved public entry points.
- Schema-first at trust boundaries, type-first for pure computation. Preserve inference, readonly semantics, semantic IDs, wire/runtime distinctions and typed errors. No unsafe type escapes.

## Structure and naming

Use English, kebab-case paths, camelCase functions/values, PascalCase types/schemas/services, `FeatureService`, `FeatureLive`, `FeatureTest`, and domain-specific file names. Follow the detailed naming table in §14.

Handwritten production limits: 8 direct files, 6 child directories, 10 combined entries, depth 4 under src, 250 nonblank lines/file, 50/function, complexity 10, nesting 3, 4 parameters. Follow separate test and generated policies. Never split code artificially to pass a limit. Use approved scaffolding for new boundaries; do not create empty packages or catch-all utilities.

All production TypeScript belongs in authorized `src/` directories, including tooling. Unit tests belong in dedicated `test/` directories, type tests in `typetest/`, and cross-package tests in the appropriate root `tests/` category. Never colocate tests or fixtures with production code.

Every workspace package and internal tool has a registered profile. Its `src/` root contains only the explicit package barrel `index.ts` and registered first-level functional modules. Each module has an explicit `index.ts`, owns its types and errors, and may depend only on modules listed in the registry. A re-export-only facade needs no artificial module. Mirror module paths under `test/` and `typetest/` where applicable; keep fixtures out of `src/`.

Use reserved filenames (`model.ts`, `schema.ts`, `service.ts`, `layer.ts`, `errors.ts`, `codec.ts`, `constants.ts`, `define.ts`, `create.ts`, `config.ts`) only for their module-owned responsibility. Descriptive names are welcome; catch-all directories and numbered partitions are not. Scaffolding proposes, but never registers or approves, a new module or package.

## Workflow

1. Read the specification, owning README, applicable ADRs and nearest local instructions.
2. Locate the existing module and permitted dependencies; make the smallest cohesive change.
3. Add behavior/type/conformance tests as applicable; update docs and approved API reports intentionally.
4. Run focused checks and `bun run verify:fast`; run additional applicable checks from §21. During Phase 0, implement real checks before claiming they exist.
5. Report what changed, actual commands/results, untested paths and blockers.
6. Merge pull requests with squash and merge. Delete the source branch after merging; GitHub does this automatically for eligible branches in this repository.

## Hard boundaries

Never relax lint, TypeScript, architecture, CI or release policies to make a task pass. Do not approve your own exceptions, new workspace boundaries or public API changes. Do not hand-edit generated files, bypass tests, fabricate results, accept broken snapshots or publish without authorization. Treat arbitrary project configuration/plugins as trusted executable code; do not expose secrets or mutate external infrastructure without explicit permissions.

Start with Phase 0 in §23. Establish a reproducible repository, verified enforcement and a minimal manually typed HTTP client before expanding scope. Any departure from the proposed baseline requires evidence and maintainer review.
