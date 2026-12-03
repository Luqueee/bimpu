import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkGenerated, generateClient, importOpenApi, writeGenerated } from '@bimpu/compiler';
import { defineProject, defineHttpContract as facadeContract } from 'bimpu';
import { defineProject as coreProject } from '@bimpu/core';
import { defineHttpContract } from '@bimpu/contracts';
import {
  createHttpClient,
  http,
  HttpResponseParseError,
  HttpStatusError,
  HttpValidationError,
} from '@bimpu/http';

assert.equal(defineProject, coreProject);
assert.equal(facadeContract, defineHttpContract);
assert.equal(http.client, createHttpClient);
assert.equal(http.define, defineHttpContract);
const failure = new Response('', { status: 500 });
assert.equal(new HttpStatusError(failure).response, failure);
assert.equal(new HttpResponseParseError(failure, 'invalid').cause, 'invalid');
assert.equal(new HttpValidationError('response', []).phase, 'response');
const schema = {
  '~standard': {
    version: 1,
    vendor: 'consumer',
    validate: (/** @type {unknown} */ value) => ({ value }),
  },
};
const contract = defineHttpContract({
  message: { method: 'GET', path: '/message', response: schema },
});
const client = http.client({
  baseUrl: 'http://example.test/',
  contract,
  fetch: async () => Response.json({ message: 'ok' }),
});
assert.deepEqual(await client.call('message'), { message: 'ok' });

const directory = String(fileURLToPath(new URL('./consumer-artifacts/', import.meta.url)));
mkdirSync(directory);
try {
  const document = `${directory}contract.json`;
  writeFileSync(
    document,
    JSON.stringify({
      openapi: '3.1.0',
      info: { title: 'Consumer', version: '1.0.0' },
      paths: {
        '/users/{id}': {
          get: {
            operationId: 'getUser',
            parameters: [
              {
                name: 'id',
                in: 'path',
                required: true,
                schema: { type: 'string', pattern: '^[a-z]+$' },
              },
            ],
            responses: {
              200: {
                description: 'A user',
                content: {
                  'application/json': {
                    schema: {
                      type: 'object',
                      required: ['id', 'name'],
                      additionalProperties: false,
                      properties: { id: { type: 'string' }, name: { type: 'string' } },
                    },
                  },
                },
              },
            },
          },
          post: {
            operationId: 'createUser',
            parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['name'],
                    properties: { name: { type: 'string' } },
                  },
                },
              },
            },
            responses: {
              201: {
                description: 'Created',
                content: { 'application/json': { schema: { type: 'string' } } },
              },
            },
          },
        },
      },
    }),
  );
  const imported = await importOpenApi(document, { roots: [directory] });
  assert.equal(imported.protocol, 'http');
  const generated = await generateClient(imported);
  const operation = Object.keys(generated.files).find((path) => path.endsWith('/getUser.ts'));
  const createOperation = Object.keys(generated.files).find((path) =>
    path.endsWith('/createUser.ts'),
  );
  assert.ok(createOperation);
  assert.ok(operation);
  const missing = await checkGenerated(imported, directory);
  assert.deepEqual(
    new Set(missing),
    new Set([...Object.keys(generated.files), 'bimpu-manifest.json']),
  );
  await writeGenerated(imported, directory);
  assert.deepEqual(await checkGenerated(imported, directory), []);

  // Bundle the generated TypeScript so both Node and Bun execute the same artifact.
  const bundle = `${directory}client.mjs`;
  execFileSync('bun', [
    'build',
    `${directory}${operation}`,
    '--target=node',
    '--packages=external',
    '--outfile',
    bundle,
  ]);
  execFileSync('bun', [
    'build',
    `${directory}${createOperation}`,
    '--target=node',
    '--packages=external',
    '--outfile',
    `${directory}create.mjs`,
  ]);
  // The generated module only exists at runtime, so load it in a separate consumer.
  const runner = `${directory}runner.mjs`;
  writeFileSync(
    runner,
    `
      import assert from 'node:assert/strict';
      import { HttpValidationError } from '@bimpu/http';
      import { createClient } from ${JSON.stringify(new URL('./client.mjs', new URL('./consumer-artifacts/', import.meta.url)).href)};
      import { createClient as createUserClient } from './create.mjs';
      let requests = 0;
      const client = createClient({
        baseUrl: 'http://example.test/',
        fetch: async (url) => {
          requests++;
          assert.equal(String(url), 'http://example.test/users/ada');
          return Response.json({ id: 'ada', name: 'Ada' });
        },
      });
      assert.deepEqual(await client.getUser({ id: 'ada' }), { id: 'ada', name: 'Ada' });
      await assert.rejects(() => client.getUser({ id: 'INVALID' }), HttpValidationError);
      assert.equal(requests, 1);
      const invalid = createClient({
        baseUrl: 'http://example.test/',
        fetch: async () => Response.json({ id: 42 }),
      });
      await assert.rejects(() => invalid.getUser({ id: 'ada' }), HttpValidationError);
      const create = createUserClient({
        baseUrl: 'http://example.test/',
        fetch: async (url, init) => {
          assert.equal(String(url), 'http://example.test/users/ada');
          assert.equal(init.method, 'POST');
          assert.equal(init.body, '{"name":"Ada"}');
          return Response.json('created', { status: 201 });
        },
      });
      assert.equal(await create.createUser({ path: { id: 'ada' }, body: { name: 'Ada' } }), 'created');
    `,
  );
  execFileSync(process.execPath, [runner]);
} finally {
  rmSync(directory, { recursive: true, force: true });
}
