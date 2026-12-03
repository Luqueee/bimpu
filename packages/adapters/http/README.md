# @bimpu/http

A Fetch-based adapter for testing HTTP services with or without contracts. Manual contracts use [Standard Schema](https://standardschema.dev/) and do not require the compiler or code generation.

> **Experimental:** this package is unpublished and its public API is still under review.

## Raw HTTP

Use the adapter without a contract when you only need the HTTP response:

```typescript
import { http } from '@bimpu/http';

const client = http.client({ baseUrl: 'https://api.example.test' });
const response = await client.get('/health');

console.log(response.status);
```

## Manual contracts

Define operations with any Standard Schema implementation. This example uses Zod 4; projects using it must declare `zod` as a dependency. Bimpu does not require Zod specifically.

```typescript
import { http } from '@bimpu/http';
import { z } from 'zod';

const path = z.object({ id: z.string() });
const body = z.object({ name: z.string() });
const user = z.object({ id: z.string(), name: z.string() });
const failure = z.object({ message: z.string() });

const contract = http.define({
  getUser: {
    method: 'GET',
    path: '/users/:id',
    params: path,
    response: user,
    responses: { 200: user, 404: failure },
  },
  createUser: {
    method: 'POST',
    path: '/users/:id',
    input: { path, body },
    responses: { 201: user, 409: failure },
  },
});

const client = http.client({ baseUrl: 'https://api.example.test', contract });

// Convenience: returns validated data, or throws for a failed status.
const found = await client.call('getUser', { id: '123' });
const created = await client.call('createUser', {
  path: { id: '456' },
  body: { name: 'Ada' },
});

// Result: inspect a declared failure without converting it to a status error.
const result = await client.result('getUser', { id: 'missing' });
if (!result.ok && result.status === 404) {
  console.log(result.data.message);
}

// Raw: deliberately send an invalid body and inspect validation evidence.
const exchange = await client.raw(
  'createUser',
  { path: { id: '456' }, body: { name: 42 } },
  { validateRequest: false },
);
console.log(exchange.response.status, exchange.responseValidation);
```

### Example responses

The following values illustrate what the example above can return; the service determines the actual status and body.

**Successful calls** return the validated response data directly:

```typescript
found; // { id: '123', name: 'Ada' }
created; // { id: '456', name: 'Ada' }
```

**Declared failures** remain available as data through `result`. For a JSON 404 response such as `{ "message": "User not found" }`, the relevant fields are:

```text
{
  ok: false,
  status: 404,
  data: { message: 'User not found' },
  body: '{"message":"User not found"}',
  response: Response (status 404)
}
```

The equivalent `client.call('getUser', { id: 'missing' })` throws `HttpStatusError` instead. A declared successful response from `result` has `ok: true`, its declared status and the validated data.

**Raw exchanges** retain validation evidence. If the server responds to the invalid request with a declared JSON 409 body `{ "message": "Invalid name" }`, the relevant fields are:

```text
{
  requestValidation: 'skipped',
  responseValidation: { ok: true, data: { message: 'Invalid name' } },
  body: '{"message":"Invalid name"}',
  response: Response (status 409)
}
```

Here `responseValidation.ok` describes whether the response matches the declared schema, not whether the HTTP status is successful. A malformed or schema-invalid response instead has `responseValidation.ok: false` and an `error`.

The legacy GET `params` form takes a flat input. Structured operations use `input: { path?, query?, headers?, body? }` and receive the corresponding object. A location is optional when its schema accepts `undefined`; if all locations are optional, the input can be omitted. To pass request options with an omitted optional input, pass `undefined` first.

## Import an OpenAPI contract

When a service already publishes an OpenAPI document, import it instead of maintaining the same schemas by hand. The compiler is optional and separate from the HTTP adapter.

For example, save this OpenAPI 3.1 document as `contracts/openapi.yaml`:

```yaml
openapi: 3.1.0
info:
  title: Users API
  version: 1.0.0
paths:
  /users/{id}:
    get:
      operationId: getUser
      parameters:
        - name: id
          in: path
          required: true
          schema:
            type: string
      responses:
        '200':
          description: A user
          content:
            application/json:
              schema:
                type: object
                required: [id, name]
                properties:
                  id:
                    type: string
                  name:
                    type: string
        '404':
          description: User not found
          content:
            application/json:
              schema:
                type: object
                required: [message]
                properties:
                  message:
                    type: string
```

Generate the client in a script run from the project root:

```typescript
import { mkdirSync } from 'node:fs';
import { importOpenApi, writeGenerated } from '@bimpu/compiler';

const contract = await importOpenApi('contracts/openapi.yaml', { roots: ['contracts'] });
mkdirSync('generated', { recursive: true });
await writeGenerated(contract, 'generated');
```

Then use the generated operation. For this document, `getUser` is emitted at the path shown below:

```typescript
import { createClient } from './generated/operations/e/2/getUser';

const users = createClient({ baseUrl: 'https://api.example.test' });

const user = await users.getUser({ id: '123' });
// Example: { id: '123', name: 'Ada' }

const result = await users.result.getUser({ id: 'missing' });
if (!result.ok && result.status === 404) {
  console.log(result.data.message); // Example: User not found
}
```

The generated client validates responses against the imported schemas using the HTTP adapter. Generated operation paths are deterministic and partitioned by operation ID; use the path emitted for your document. The consumer must declare `@bimpu/http` and `ajv@8.17.1` as runtime dependencies, and use `@bimpu/compiler` for generation. These packages are not published yet.

This is a supported subset of OpenAPI 3.1, not a complete implementation. Remote references, security declarations and unsupported serialization styles are rejected. See the [compiler README](../../compiler/README.md) for the full current subset and dependency details.

## Credentials and cancellation

Bind credentials to a client rather than embedding them in contracts. Credential-bearing requests reject redirects and must stay on the configured origin.

```typescript
const authenticated = http.client({
  baseUrl: 'https://api.example.test',
  credentials: { type: 'bearer', token: 'your-token' },
});

const controller = new AbortController();
const response = await authenticated.get('/health', { signal: controller.signal });
```

Header API keys are also supported with `{ type: 'api-key', in: 'header', name, value }`. Query API keys are not supported because URLs can expose credentials. In real applications, obtain tokens from a secure source instead of hard-coding them.

## Serialization and validation

- **Methods:** GET, POST, PUT, PATCH and DELETE. GET bodies are rejected.
- **Path:** `:name` and `{name}` placeholders support percent-encoded scalars and simple comma-separated arrays.
- **Query:** scalars and repeated array keys use form serialization with `explode: true`. Nested objects and other styles are unsupported.
- **Headers:** names are case-insensitive, arrays use comma separation and `undefined` values are omitted.
- **Body:** JSON distinguishes an absent `undefined` from `null`, `false` and zero.
- **Schemas:** request schema outputs are wire values, including asynchronous transformations; no reverse transform is inferred. Response schema outputs are returned as decoded values. `validateRequest: false` skips request validation and transforms, not wire serialization checks.
- **Responses:** declare status-specific `responses`, with `undefined` for an empty body such as 204. `call` throws `HttpStatusError` for unsuccessful statuses; `result` returns declared status-aware results; `raw` exposes response and validation evidence. Declared JSON responses require a JSON media type; legacy GET response validation retains its earlier media-type behavior.
- **Limits:** validated responses over 1 MiB are rejected. JSON numbers use IEEE-754 semantics: decimal literals with more than 15 significant digits, non-finite results, underflow to zero and unsafe integers are rejected. Represent higher-precision values as strings. Non-finite and unsafe integer request values are also rejected.

For imported contracts and generated clients, see the [compiler README](../../compiler/README.md).
