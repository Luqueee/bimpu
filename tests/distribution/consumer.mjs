import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execPath } from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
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
import {
  fiberSourceImporter,
  fiberSourceAdapter,
  FiberSourceError,
  resolveFiberAnalyzer,
} from '@luqu/discovery-go';
import {
  expressSourceImporter,
  expressSourceAdapter,
  ExpressSourceError,
  fastifySourceImporter,
  fastifySourceAdapter,
  FastifySourceError,
} from '@luqu/discovery-ts';
import { defineSourceAdapter } from '@luqu/discovery';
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
assert.equal(typeof defineSourceAdapter, 'function');
assert.equal(fiberSourceAdapter.kind, 'fiber');
assert.equal(expressSourceAdapter.kind, 'express');
assert.equal(fastifySourceAdapter.kind, 'fastify');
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
  const projectClients = await generateProjectClients('checkout', { api: imported });
  assert.match(projectClients.manifest, /"method": "GET"[\s\S]*"params"/);
  assert.match(projectClients.declarations, /path: /);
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
      fastifySourceImporter.load({
        root: directory,
        entry: 'missing.mjs',
        operations: [{ id: 'check', path: '/check' }],
      }),
    FastifySourceError,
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
  copyFileSync(new URL('./consumer-runner.mjs.txt', import.meta.url), runner);
  execFileSync(process.execPath, [runner, pathToFileURL(bundle).href]);
} finally {
  rmSync(directory, { recursive: true, force: true });
}
