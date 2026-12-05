import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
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
import { docker } from '@luqu/containers';
import { checkProjects, generateProjects, testProjects } from 'luqu/cli';
import { project } from 'luqu/vitest';
import {
  fiberSourceImporter,
  fiberSourceAdapter,
  FiberSourceError,
  ginSourceImporter,
  ginSourceAdapter,
  GinSourceError,
  resolveGoAnalyzer,
} from '@luqu/discovery-go';
import {
  expressSourceImporter,
  expressSourceAdapter,
  ExpressSourceError,
  fastifySourceImporter,
  fastifySourceAdapter,
  FastifySourceError,
} from '@luqu/discovery-ts';
import {
  defineSourceAdapter,
  parseRoutePattern,
  httpMethods,
  validateSelections,
  sha256,
  treeDigest,
} from '@luqu/discovery';
import {
  CycleError,
  plan,
  ref,
  ResourceError,
  runContainerConformance,
  withEnvironment,
  withSession,
} from '@luqu/runtime';
import { defineProject as coreProject } from '@luqu/core';
import { defineHttpContract, assembleHttpContract, ContractAssemblyError } from '@luqu/contracts';
import { validateHttpOperations } from '@luqu/contracts';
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
assert.equal(ginSourceAdapter.kind, 'gin');
assert.equal(expressSourceAdapter.kind, 'express');
assert.equal(fastifySourceAdapter.kind, 'fastify');
assert.deepEqual(parseRoutePattern('/users/:id'), { params: ['id'], template: '/users/{id}' });
assert.equal(parseRoutePattern('/users/*'), undefined);
assert.deepEqual(httpMethods, ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
assert.match(validateSelections([{ id: 'raw', path: '/x' }]) ?? '', /raw/);
assert.equal(sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
assert.equal(typeof treeDigest, 'function');
const located = { file: 'app.mjs', schema: { type: 'string' } };
const getUser = {
  id: 'getUser',
  method: 'GET',
  path: '/users/{id}',
  file: 'app.mjs',
  pointer: '/x/1',
  parameters: [{ ...located, pointer: '/x/1/id', name: 'id', in: 'path', required: true }],
  responses: [{ ...located, pointer: '/x/1/200', status: 200 }],
};
const appSources = [{ file: 'app.mjs', sha256: sha256('app') }];
assert.equal(
  assembleHttpContract({ sources: appSources, operations: [getUser] }).operations[0]?.path,
  '/users/{id}',
);
assert.throws(
  () => assembleHttpContract({ sources: appSources, operations: [{ ...getUser, parameters: [] }] }),
  ContractAssemblyError,
);
const informational = {
  ...assembleHttpContract({ sources: appSources, operations: [getUser] }).operations[0],
  responses: [{ status: 100 }, { status: 200 }],
};
assert.throws(() => validateHttpOperations([informational]), ContractAssemblyError);
validateHttpOperations([informational], { strict: false });
if (typeof execPath !== 'string') throw new TypeError('Expected Node executable path');
assert.equal(resolveGoAnalyzer(execPath), execPath);
assert.deepEqual(plan({}), []);
assert.equal(await withSession({}, async (session) => Object.keys(session.outputs).length), 0);
const functions = [ref, runContainerConformance, docker, generateProjects];
for (const value of [...functions, checkProjects, testProjects])
  assert.equal(typeof value, 'function');
assert.ok([CycleError, ResourceError].every((type) => type.prototype instanceof Error));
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
  copyFileSync(new URL('./consumer-openapi.json', import.meta.url), document);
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
      ginSourceImporter.load({
        root: directory,
        analyzer: `${directory}missing-binary`,
        operations: [{ id: 'check', path: '/check' }],
      }),
    GinSourceError,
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
