import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';

for (const name of ['@bimpu/http', '@bimpu/compiler', '@bimpu/web']) {
  assert.throws(() => import.meta.resolve(name), { code: 'ERR_MODULE_NOT_FOUND' });
}

const start = performance.now();
const facade = await import('bimpu');
const elapsedMs = performance.now() - start;
assert.equal(typeof facade.defineProject, 'function');
assert.equal(typeof facade.defineHttpContract, 'function');
const { heapUsed, rss } = process.memoryUsage();
console.log(JSON.stringify({ coldImportMs: elapsedMs, heapUsed, rss, node: process.version }));
