# @bimpu/http

Minimal Fetch-based HTTP adapter for raw GET requests and manually declared, runtime-validated GET operations.

- Public entry: `@bimpu/http`
- Production dependencies: `@bimpu/contracts`, `@standard-schema/spec`, `effect`
- Raw `client.get` returns the untouched `Response`; call a declared operation with `client.call('operationName', input)`. Operations without parameters use `client.call('operationName', options?)`.
- Base URLs with a path resolve operation paths below that path whether or not the base URL ends in `/`.
- Typed operations validate parameters and successful JSON bodies, and throw `HttpStatusError` with the original `Response` on non-2xx status, `HttpResponseParseError` for invalid JSON, and `HttpValidationError` for schema mismatches.
- Declared operations use an internal Effect workflow with one Promise execution boundary. Public callers do not need Effect; transport and schema rejections retain their original identities and abort signals are forwarded to fetch. Raw `get` remains a direct Fetch operation.
- The adapter does not implement query/body serialization, OpenAPI import, retries, or non-GET operations.
- Build workspace packages before running public-entry tests with `bun --bun vitest run packages/adapters/http/test`; run the root typecheck to check `typetest/client/inference.test-d.ts`. Source responsibilities are grouped under `client/`, `request/`, `response/`, and `validation/`.
