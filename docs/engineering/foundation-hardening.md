# Foundation hardening report

Status: foundation hardening and the candidate API reports were approved by the maintainer. The type-model change below is authorized specifically for the widened-contract defect. No Phase 1 production feature is authorized by this report.

## Operation type safety and migration

Previously, `GetOperation<TParams, TResponse>` was an interface with `params?: TParams`. An explicitly annotated value therefore lost the fact that its parameters existed, and the HTTP client inferred an operation without required input. An optional property cannot express whether a particular runtime operation has parameters.

The proposed `GetOperation<TParams = undefined, TResponse = StandardSchemaV1>` is a discriminated generic union: a schema-valued `TParams` requires `params`; `undefined` permits no `params`. `HttpContract` accepts either branch. Literal contracts preserve inference. `GetOperation<typeof params, typeof response>` now requires parameters, while `GetOperation<undefined, typeof response>` describes a parameterless operation. Annotated contracts containing operations of those types preserve their respective call signatures. Fully widening to the generic `HttpContract` destroys operation-specific information; because TypeScript cannot reconstruct it, calls through this ambiguous type are rejected. Preserve specific properties with `satisfies HttpContract` or an explicit per-operation contract type instead.

Alternatives considered: retaining an optional `params` property cannot distinguish the two runtime shapes; a plain union without a generic loses the supplied schema type on annotation; overloads cannot recover information erased by widening. The selected generic distributes over the two shapes and preserves inference without unchecked assertions. The default has changed: a bare `GetOperation` now means a parameterless operation. Explicit consumers of the old type must select their parameter and response schema types. This breaking type-level change and its candidate API reports were approved by the maintainer.

## Runtime and tooling changes

- Response parsing must preserve cancellation and transport read errors; only a JSON syntax failure is classified as `HttpResponseParseError`.
- Base URLs with a pathname resolve operations underneath that path with or without a trailing slash.
- A foreign-realm signal was reproduced against the original built adapter: a jsdom `AbortController` signal was not an instance of the host `AbortSignal`, and the adapter forwarded `null` rather than the signal. The temporary installation was outside the workspace and removed.
- Test selection analysis follows runner re-exports across test files; it must still reject focused or skipped cases without rejecting unrelated names.
- Distribution selection is based on approved registry and workspace metadata rather than a hardcoded package list. Public entrypoints require consumer coverage. Standalone API reports are rebuilt before comparison.
- HTTP tests exercise Effect's actual Standard Schema adapter, including asynchronous decoding and transformation; no new permanent dependency was added.

## Validation and review

Local verification before API baseline approval on macOS ARM64 with Bun 1.3.14, Node 25.2.1 and Go 1.27.4:

| Command                         | Observed result                                                                                                                                   |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bun install --frozen-lockfile` | Passed; lockfile unchanged.                                                                                                                       |
| `bun run format:check`          | Passed.                                                                                                                                           |
| `bun run check:architecture`    | Passed, including positive and negative runner-selection cases.                                                                                   |
| `bun run lint`                  | Passed with type-aware Oxlint.                                                                                                                    |
| `bun run typecheck`             | Passed, including inferred, explicitly annotated, parameterless and fully widened operation tests.                                                |
| `bun run test:unit`             | Passed: 15 test files, 69 tests, including the Go HTTP conformance fixture.                                                                       |
| `bun run test:distribution`     | Passed: four tarballs installed in isolated Node consumers; public entries and declarations checked. Node printed an experimental loader warning. |
| `bun run check:api`             | Failed as expected: changed contracts and HTTP declarations differ from their approved reports.                                                   |
| `bun run verify:fast`           | Failed at `check:api` for that same unapproved baseline drift; later steps passed when run independently.                                         |

The maintainer approved the contracts and HTTP candidates in [`foundation-api-candidate/`](foundation-api-candidate/); their corresponding `etc` reports have been updated. The API drift failures above describe the state before that approval. Branch-protection policy is unchanged.
