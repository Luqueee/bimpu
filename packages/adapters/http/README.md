# @bimpu/http

Minimal Fetch-based HTTP adapter for raw GET requests and manually declared, runtime-validated GET operations.

- Public entry: `@bimpu/http`
- Production dependencies: `@bimpu/contracts`, `@standard-schema/spec`
- Raw `client.get` returns the untouched `Response`; call a declared operation with `client.call('operationName', input)`. Operations without parameters use `client.call('operationName', options?)`.
- Typed operations validate parameters and successful JSON bodies, and throw `HttpStatusError` with the original `Response` on non-2xx status, `HttpResponseParseError` for invalid JSON, and `HttpValidationError` for schema mismatches.
- The adapter does not implement query/body serialization, OpenAPI import, retries, or non-GET operations.
- Build workspace packages before running public-entry tests with `bun --bun vitest run packages/adapters/http/test`; run the root typecheck to check `typetest/inference.test-d.ts`.
