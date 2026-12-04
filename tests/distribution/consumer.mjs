import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execPath } from 'node:process';
import { fileURLToPath } from 'node:url';
import { checkGenerated, generateClient, importOpenApi, writeGenerated } from '@luqu/compiler';
import {
  checkGenerated as codegenCheck,
  generateClient as codegenGenerate,
  writeGenerated as codegenWrite,
  bundleSchemas,
  listKeys,
  mapKeys,
  scalarKeys,
  schemaKeys,
  generateOpenApi,
  generateProjectClients,
} from '@luqu/codegen';
import { defineProject, defineHttpContract as facadeContract, defineTestConfig } from 'luqu';
import { project } from 'luqu/vitest';
import { fiberSourceImporter, FiberSourceError, resolveFiberAnalyzer } from '@luqu/discovery-go';
import { expressSourceImporter, ExpressSourceError } from '@luqu/discovery-typescript';
import { withEnvironment } from '@luqu/runtime';
import { defineProject as coreProject } from '@luqu/core';
import { defineHttpContract } from '@luqu/contracts';
import {
  createHttpClient,
  http,
  HttpResponseParseError,
  HttpStatusError,
  HttpValidationError,
} from '@luqu/http';

assert.equal(defineProject, coreProject);
if (typeof execPath !== 'string') throw new TypeError('Expected Node executable path');
assert.equal(resolveFiberAnalyzer(execPath), execPath);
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
  await assert.rejects(
    () => generateProjectClients('checkout', { api: imported }),
    /Unsupported project client operation/,
  );
  const config = defineTestConfig({
    projects: {
      checkout: { include: ['missing.test.ts'], services: {} },
    },
  });
  assert.deepEqual(config.projects.checkout.include, ['missing.test.ts']);
  await assert.rejects(
    () =>
      fiberSourceImporter.load({
        root: directory,
        analyzer: `${directory}missing-binary`,
        operations: [{ id: 'check', path: '/check' }],
      }),
    FiberSourceError,
  );
  await assert.rejects(
    () =>
      expressSourceImporter.load({
        root: directory,
        entry: 'missing.mjs',
        operation: { id: 'check', path: '/check' },
      }),
    ExpressSourceError,
  );
  await assert.rejects(
    () =>
      withEnvironment(
        {
          api: {
            cwd: directory,
            command: ['unused'],
            ready: { path: '/', timeoutMs: 100 },
            env: { PEER_URL: { service: 'missing' } },
          },
        },
        async () => project('checkout'),
      ),
    /Missing service dependency/,
  );
  assert.equal(imported.protocol, 'http');
  assert.deepEqual(await codegenGenerate(imported), await generateClient(imported));
  const emitted = generateOpenApi(imported, 'consumer').files['openapi.yaml'];
  assert.match(emitted ?? '', /^openapi: 3\.1\.0/);
  assert.equal(generateOpenApi(imported, 'consumer').files['openapi.yaml'], emitted);
  const bundled = bundleSchemas(imported.schemas);
  assert.equal(bundled.names.size, imported.schemas.length);
  assert.ok(listKeys.anyOf && mapKeys.properties && scalarKeys.type && schemaKeys.items);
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
    new Set([...Object.keys(generated.files), 'luqu-manifest.json']),
  );
  await writeGenerated(imported, directory);
  await codegenWrite(imported, directory);
  assert.deepEqual(await codegenCheck(imported, directory), []);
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
      import { HttpValidationError } from '@luqu/http';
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
