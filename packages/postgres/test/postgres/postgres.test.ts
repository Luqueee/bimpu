import { withSession } from '@luqu/runtime';
import type { ContainerRuntime, ContainerSpec } from '@luqu/runtime';
import { expect, it } from 'vitest';
import { postgres } from '../../src/postgres';

async function start(options?: Parameters<typeof postgres>[0]) {
  const specs: ContainerSpec[] = [];
  const execs: (readonly string[])[] = [];
  const runtime: ContainerRuntime = {
    async run(spec) {
      specs.push(spec);
      return {
        id: 'c1',
        host: '127.0.0.1',
        ports: { 5432: 49200 },
        async exec(command) {
          execs.push(command);
          return { exitCode: 0, stdout: '' };
        },
        logs: async () => '',
        remove: async () => {},
      };
    },
    listByLabel: async () => [],
  };
  const outputs = await withSession({ db: postgres(options) }, async (s) => s.outputs.db, {
    capabilities: { containers: runtime },
  });
  return { outputs, spec: specs[0], exec: execs[0] };
}

it('configures the server and builds a connection URL', async () => {
  const { outputs, spec } = await start({ user: 'app', password: 'p@ss/w:rd', database: 'shop' });
  expect(spec).toMatchObject({
    image: 'postgres:17',
    ports: [5432],
    env: { POSTGRES_USER: 'app', POSTGRES_PASSWORD: 'p@ss/w:rd', POSTGRES_DB: 'shop' },
  });
  expect(outputs?.url).toBe('postgres://app:p%40ss%2Fw%3Ard@127.0.0.1:49200/shop');
  expect(new URL(outputs?.url ?? '').password).toBe('p%40ss%2Fw%3Ard');
});

it('waits for TCP readiness, not for the init-phase socket server', async () => {
  const { exec } = await start();
  expect(exec).toEqual(['pg_isready', '-h', '127.0.0.1', '-U', 'postgres', '-d', 'app']);
});
