import assert from 'node:assert/strict';
import { docker } from '@luqu/containers';
import { postgres } from '@luqu/postgres';
import {
  container,
  CycleError,
  external,
  handle,
  plan,
  ref,
  ResourceError,
  runContainerConformance,
  service,
  withSession,
} from '@luqu/runtime';

const functions = [ref, handle, container, external, service, runContainerConformance, docker];
for (const value of [...functions, postgres, plan, withSession])
  assert.equal(typeof value, 'function');
assert.ok([CycleError, ResourceError].every((type) => type.prototype instanceof Error));
assert.deepEqual(plan({}), []);
assert.equal(await withSession({}, async (session) => Object.keys(session.outputs).length), 0);

// A reference by binding is resolved against the environment it is planned in.
const api = service({
  command: ['unused'],
  env: { DATABASE_URL: ref(handle('db'), 'url') },
  ready: { path: '/health' },
});
assert.deepEqual(plan({ api, db: external({ url: 'postgres://staging/app' }) }), [['db'], ['api']]);
assert.throws(() => plan({ api }), /binding "db"/);

// A resource that needs containers receives them as a capability, never as an argument.
const runtime = {
  run: async () => ({
    id: 'c1',
    host: '127.0.0.1',
    ports: { 5432: 49200 },
    exec: async () => ({ exitCode: 0, stdout: '' }),
    logs: async () => '',
    remove: async () => {},
  }),
  listByLabel: async () => [],
};
const url = await withSession({ db: postgres() }, async (session) => session.outputs.db?.url, {
  capabilities: { containers: runtime },
});
assert.equal(url, 'postgres://postgres:luqu@127.0.0.1:49200/app');
await assert.rejects(
  withSession({ db: postgres() }, async () => {}),
  (error) => /capabilities\.containers/.test(String(error.cause)),
);
