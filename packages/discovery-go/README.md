# @bimpu/discovery-go

Internal Go source discovery. The TypeScript bridge decodes the helper report and maps it to the portable HTTP contract. Fiber v3 rules live in `analyzer/internal/frameworks/fiber/`.

The installed helper supports Linux x64 and macOS arm64. Installation does not compile Go; analyzing source on a cache miss still requires Go 1.25. For development or unsupported platforms, build a helper in `analyzer/` with `go build -o /absolute/path/to/bimpu-go-discovery ./cmd/bimpu-go-discovery` and pass its absolute path as `analyzer`.

From the workspace root, `bun run pack:go-analyzers <output-directory>` cross-compiles and packs both platform tarballs. Release CI needs Go 1.25 and must publish those tarballs at the bridge package version before publishing the bridge; this command does not publish.

Go analyzer tests live in `analyzer/test/fiber/` and use the analyzer entry rather than private helpers. The real server and generated client are exercised in `tests/generation/fiber/shared-request/generate.test.ts` at the workspace root.
