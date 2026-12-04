import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { LuquConfig } from 'luqu';

const workspace = fileURLToPath(new URL('../../../', import.meta.url));
const cli = join(workspace, 'packages/luqu/dist/cli/bin.js');
const fixture = fileURLToPath(new URL('./gin-services/', import.meta.url));
const app = fileURLToPath(new URL('./gin-app/', import.meta.url));
let root = '';
let goBin = '';

function buildGo(cwd: string, binary: string, target: string): void {
  execFileSync('go', ['build', '-mod=readonly', '-o', binary, target], {
    cwd,
    stdio: 'inherit',
    timeout: 60_000,
  });
}

beforeAll(() => {
  goBin = join(execFileSync('go', ['env', 'GOROOT'], { encoding: 'utf8' }).trim(), 'bin');
  root = mkdtempSync(join(workspace, '.luqu-methods-gin-'));
  buildGo(
    join(workspace, 'packages/discovery/go/analyzer'),
    join(root, 'analyzer'),
    './cmd/luqu-go-discovery',
  );
  buildGo(app, join(root, 'server'), '.');
  copyFileSync(join(fixture, 'resource.test.ts.txt'), join(root, 'resource.test.ts'));
}, 120_000);
afterAll(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

function run(...args: string[]) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${goBin}:${process.env.PATH ?? ''}`, CI: 'true', NO_COLOR: '1' },
    timeout: 60_000,
  });
}

it('generates typed clients for Gin routes with binding rules and basic auth and calls them', () => {
  const config: LuquConfig = {
    projects: {
      'methods-gin': {
        include: ['resource.test.ts'],
        services: {
          api: {
            source: {
              kind: 'gin',
              root: app,
              analyzer: join(root, 'analyzer'),
              operations: [
                { id: 'getUser', method: 'GET', path: '/users/:id' },
                { id: 'createUser', method: 'POST', path: '/users' },
                { id: 'putUser', method: 'PUT', path: '/users/:id' },
                { id: 'deleteUser', method: 'DELETE', path: '/users/:id' },
                { id: 'stats', method: 'GET', path: '/admin/stats' },
              ],
            },
            process: {
              cwd: root,
              command: [join(root, 'server')],
              ready: { path: '/health', timeoutMs: 5000 },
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
  const manifest = readFileSync(join(root, '.luqu/methods-gin/clients.json'), 'utf8');
  expect(manifest).toContain('"method": "GET"');
  expect(manifest).toContain('"method": "DELETE"');
  expect(manifest).toContain('"minLength": 3');
  expect(manifest).toContain('"Authorization"');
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
      join(root, '.luqu/methods-gin/clients.d.ts'),
      join(root, 'resource.test.ts'),
    ],
    { cwd: root, stdio: 'inherit', timeout: 20_000 },
  );
  const execution = run('test');
  expect(execution.status, execution.stdout + execution.stderr).toBe(0);
}, 120_000);
