# Scaffold proposals

Preview a package, adapter or feature (no files are written by default):

```sh
bun run scaffold:package --name example
bun run scaffold:adapter --name example
bun run scaffold:feature --package @bimpu/core --name example
```

To write a proposal, supply actual source files with `--entry <path> --implementation <path> --test <path> --write`. All three must contain source; the scaffold does not invent placeholder behavior or tests. For packages and adapters, the entry and implementation become `src/index.ts` and `src/model.ts`; for features they become `src/<name>/index.ts` and `src/<name>/model.ts`. The test becomes `test/<name>.test.ts`. Write imports for those destination paths. Without source inputs, preview shows the boundary and any supporting configuration only; it cannot be written.

Existing targets are never overwritten. The JSON output includes a proposed boundary and its files; save it for maintainer review. No workspace, policy, dependency or registry entry is changed or approved automatically. New boundaries and public exports require maintainer approval and corresponding reviewed configuration before repository validation can pass. The scaffold does not run validation; after review, validate the supplied code and configuration with the applicable repository checks.

Run scaffold tests with `bun --bun vitest run tooling/scaffold/test/scaffold.test.ts`. After approval and configuration, run the applicable repository validation commands.
