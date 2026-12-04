# 0009 — Go source discovery architecture and Gin plan

Status: accepted by the maintainer.

## Decision

Go source discovery is split into a framework-neutral core and one analyzer per framework, so Gin can be added without copying Fiber.

1. **Go helper** (`packages/discovery/go/analyzer`). `internal/gosource` owns package loading (`go/packages`, with `Config.Context`), source hashing, module-relative locations, located `*Diagnostic` errors, Go type to JSON Schema, route-path helpers and the report types. `internal/frameworks/<name>` owns the recognition of one framework's API. A framework is one `Analyze(ctx, root, selections)` function; `cmd/luqu-go-discovery` keeps a registry of them. Panic and recover stay inside the analysis packages and are converted to errors at one boundary (Effective Go), and code that does I/O returns errors.
2. **Protocol.** `luqu-go-discovery <framework> <absolute-module-root> <id> <METHOD> <path> [...]`; the report is version 3. A mismatched helper and bridge fail with a clear message instead of mis-parsing.
3. **Bridge** (`@luqu/discovery-go`). `helper/` holds the process runner, report decoding, validation, contract mapping, cache fingerprint and analyzer resolution; `fiber/` is a thin adapter (and `gin/` will be). `resolveFiberAnalyzer` is replaced by `resolveGoAnalyzer` (no alias). Pointer naming per framework (`/fiber/<offset>`) is unchanged, so contract ids do not change.
4. **Go quality gates** run in CI over the analyzer: `gofmt`, `goimports -local luqu.internal`, `go vet`, `staticcheck` (pinned) and `go test`. Tests are table-driven with subtests and `txtar` fixtures; assertions stay in the test functions.

## Gin (next change, decided by the maintainer)

- Router: `gin.New()` or `gin.Default()` in `main` or in a function returning `*gin.Engine`; `Group` with a literal prefix; `GET`, `POST`, `PUT`, `PATCH`, `DELETE`; handlers may be declared functions or function literals.
- Evidence: `c.Param`, `c.Params.ByName`, `c.Query`, `c.DefaultQuery`, `c.GetHeader`; `ShouldBindJSON`/`BindJSON`/`Bind` on a local struct; `c.JSON` and `c.AbortWithStatusJSON` with a `gin.H` literal or a struct. `binding` tags map to JSON Schema (`required`, `min`, `max`, `len`, `oneof`, `email`); unknown tags are rejected.
- Several responses with the same status become one response whose schema is the `anyOf` of the distinct shapes.
- Known authentication middleware (for example `gin.BasicAuth`) is recognised to declare the `Authorization` header; any other `Use` or group middleware is rejected.
- Out of scope: `c.String`, `Data`, `HTML`, `Redirect`, wildcard routes.

## Consequences

The TypeScript bridge shrinks per framework to roughly the adapter's names. The helper and the bridge ship at the same package version, so the protocol change needs no compatibility layer. `go.mod` and `go.sum` of the analyzer are not tidy (`go mod tidy -diff` marks `golang.org/x/tools` as direct and adds one `go.sum` line); fixing that touches the offline staging of external cases and is left as a separate change.
