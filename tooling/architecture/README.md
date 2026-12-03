# Architecture validator

Checks the canonical policy and registry in `tooling/policies` against workspace source boundaries, dependencies, imports, exports and structural rules. Run `bun run check:architecture`; use `bun tooling/architecture/src/check.ts --json` for machine-readable diagnostics. Validator fixtures live in `test/` and run with `bun --bun vitest run tooling/architecture/test/check.test.ts`.

The validator is under development. Passing results do not replace maintainer review or repository branch protection.
