# Distribution tooling

Build and consumer checks for the Phase 0 packages. Run `bun run build` to generate JavaScript and declarations, and `bun run test:distribution` to pack the packages and check an isolated Node and TypeScript consumer. The build turns extensionless TypeScript source imports into Node-compatible ESM and declarations; package exports point to built artifacts rather than private sources. Clean-consumer verification is required before claiming runtime support.

`bun run build && bun run check:api` compares every workspace public entry's declaration report with its versioned baseline. Reports include the entry declaration and its transitively referenced package-local declaration files, so they may include non-public declarations and are not proof of semantic compatibility. External declarations are not expanded. Missing, changed, and obsolete reports fail the check.

To propose a change, build and run `bun run propose:api <new-directory>`. The command creates a separate directory and never overwrites baselines. Compare the candidate files with the existing `etc/*.api.md` reports, update the baselines deliberately, and request maintainer review. The initial reports are proposals, not approved APIs.
