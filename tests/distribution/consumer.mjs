import assert from 'node:assert/strict';
import { defineProject } from 'bimpu';
import { defineProject as coreProject } from '@bimpu/core';
import { defineHttpContract } from '@bimpu/contracts';
import { http } from '@bimpu/http';

assert.equal(defineProject, coreProject);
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
