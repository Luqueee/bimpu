# Distribution tooling

Build and consumer checks for the Phase 0 packages. Run `bun run build` to generate JavaScript and declarations, and `bun run test:distribution` to pack the packages and check an isolated Node and TypeScript consumer. The build turns extensionless TypeScript source imports into Node-compatible ESM and declarations; package exports point to built artifacts rather than private sources. Clean-consumer verification is required before claiming runtime support.
