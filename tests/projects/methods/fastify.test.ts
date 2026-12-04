import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { LuquConfig } from 'luqu';

const workspace = fileURLToPath(new URL('../../../', import.meta.url));
const cli = join(workspace, 'packages/luqu/dist/cli/bin.js');
const fixture = fileURLToPath(new URL('./fastify-services/', import.meta.url));
let root = '';

beforeAll(() => {
  root = mkdtempSync(join(workspace, '.luqu-methods-fastify-'));
  for (const file of ['app.mjs', 'server.mjs', 'resource.test.ts'])
    copyFileSync(join(fixture, `${file}.txt`), join(root, file));
});
afterAll(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

function run(...args: string[]) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, CI: 'true', NO_COLOR: '1' },
    timeout: 60_000,
  });
}

it('generates typed clients for Fastify GET, PUT and DELETE routes and calls them', () => {
  const config: LuquConfig = {
    projects: {
      'methods-fastify': {
        include: ['resource.test.ts'],
        services: {
          api: {
            source: {
              kind: 'fastify',
              root,
              entry: 'app.mjs',
              operations: [
                { id: 'getUser', method: 'GET', path: '/users/:id' },
                { id: 'putUser', method: 'PUT', path: '/users/:id' },
                { id: 'deleteUser', method: 'DELETE', path: '/users/:id' },
              ],
            },
            process: {
              cwd: root,
              command: [process.execPath, 'server.mjs'],
              ready: { path: '/health', timeoutMs: 8000 },
            },
          },
        },
      },
    },
  };
  writeFileSync(
    join(root, 'luqu.config.ts'),
    `import { defineTestConfig } from 'luqu';\nexport default defineTestConfig(${JSON.stringify(config)});\n`,
  );
  const generation = run('generate');
  expect(generation.status, generation.stdout + generation.stderr).toBe(0);
  const manifest = readFileSync(join(root, '.luqu/methods-fastify/clients.json'), 'utf8');
  expect(manifest).toContain('"method": "GET"');
  expect(manifest).toContain('"method": "DELETE"');
  execFileSync(
    'node',
    [
      join(workspace, 'node_modules/typescript/bin/tsc'),
      '--ignoreConfig',
      '--noEmit',
      '--strict',
      '--skipLibCheck',
      '--module',
      'esnext',
      '--moduleResolution',
      'bundler',
      '--target',
      'esnext',
      '--types',
      'node',
      join(root, '.luqu/methods-fastify/clients.d.ts'),
      join(root, 'resource.test.ts'),
    ],
    { cwd: root, stdio: 'inherit', timeout: 20_000 },
  );
  const execution = run('test');
  expect(execution.status, execution.stdout + execution.stderr).toBe(0);
}, 120_000);
