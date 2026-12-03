import assert from 'node:assert/strict';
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
  writeFileSync(document, JSON.stringify({ openapi: '3.1.0', info: {}, paths: {} }));
  const imported = await importOpenApi(document, { roots: [directory] });
  assert.equal(imported.protocol, 'http');
  const generated = await generateClient(imported);
  assert.equal(typeof generated.files['runtime.ts'], 'string');
  assert.deepEqual(await checkGenerated(imported, directory), [
    'bimpu-manifest.json',
    'runtime.ts',
  ]);
  await writeGenerated(imported, directory);
  assert.deepEqual(await checkGenerated(imported, directory), []);
} finally {
  rmSync(directory, { recursive: true, force: true });
}
