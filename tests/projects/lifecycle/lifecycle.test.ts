import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  chmodSync,
  cpSync,
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { importOpenApi } from '@luqu/compiler';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { LuquConfig } from 'luqu';

const workspace = fileURLToPath(new URL('../../../', import.meta.url));
const cli = join(workspace, 'packages/luqu/dist/cli/bin.js');
const fixture = fileURLToPath(new URL('./services/', import.meta.url));
const fiberRoot = fileURLToPath(
  new URL('../../generation/fiber/shared-request/app/', import.meta.url),
);
const names = ['checkout', 'returns'] as const;
let root = '';
let analyzer = '';
let billing = '';
let goBin = '';

function buildGo(cwd: string, binary: string, target: string): void {
  execFileSync('go', ['build', '-mod=readonly', '-o', binary, target], {
    cwd,
    stdio: 'inherit',
    timeout: 45_000,
  });
}

beforeAll(() => {
  goBin = join(execFileSync('go', ['env', 'GOROOT'], { encoding: 'utf8' }).trim(), 'bin');
  root = mkdtempSync(join(workspace, '.luqu-project-'));
  analyzer = join(root, 'analyzer');
  billing = join(root, 'billing');
  buildGo(join(workspace, 'packages/discovery/go/analyzer'), analyzer, './cmd/luqu-go-discovery');
  buildGo(fiberRoot, billing, '.');
  for (const file of ['app.mjs', 'order.mjs', 'server.mjs', 'checkout.test.ts', 'returns.test.ts'])
    copyFileSync(join(fixture, `${file}.txt`), join(root, file));
}, 95_000);

afterAll(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

function scenario(name: string, relaxed: boolean, fail = false): LuquConfig['projects'][string] {
  return {
    include: [relaxed ? 'returns.test.ts' : 'checkout.test.ts'],
    services: {
      orders: {
        source: {
          kind: 'express',
          root,
          entry: 'app.mjs',
          operation: { id: relaxed ? 'submit' : 'create', path: '/api/submit' },
        },
        process: {
          cwd: root,
          command: [process.execPath, 'server.mjs'],
          env: {
            BILLING_URL: { service: 'billing' },
            LUQU_FIXTURE_PID: `${name}-orders.pid`,
            LUQU_FIXTURE_PROJECT: name,
            LUQU_FIXTURE_FAIL: fail ? 'yes' : 'no',
          },
          ready: { path: '/health', timeoutMs: fail ? 800 : 5000 },
        },
      },
      billing: {
        source: {
          kind: 'fiber',
          root: fiberRoot,
          analyzer,
          operations: [
            { id: relaxed ? 'refund' : 'byEmail', path: relaxed ? '/api/relaxed' : '/api/strict' },
          ],
        },
        process: {
          cwd: root,
          command: [billing],
          env: { LUQU_FIXTURE_PID: `${name}-billing.pid` },
          ready: { path: '/health', timeoutMs: 5000 },
        },
      },
    },
  };
}

function configure(projects: LuquConfig['projects']): void {
  writeFileSync(
    join(root, 'luqu.config.ts'),
    `import { defineTestConfig } from 'luqu';\nexport default defineTestConfig(${JSON.stringify({ projects })});\n`,
  );
}

function run(...args: string[]) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${goBin}:${process.env.PATH ?? ''}`, CI: 'true', NO_COLOR: '1' },
    timeout: 30_000,
  });
}

function checkTypes(): void {
  const tsc = join(workspace, 'node_modules/typescript/bin/tsc');
  execFileSync(
    'node',
    [
      tsc,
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
      ...names.flatMap((name) => [
        join(root, '.luqu', name, 'clients.d.ts'),
        join(root, `${name}.test.ts`),
      ]),
    ],
    { cwd: root, stdio: 'inherit', timeout: 10000 },
  );
}

function assertReleased(project: string): void {
  for (const service of ['orders', 'billing']) {
    const pid = Number(readFileSync(join(root, `${project}-${service}.pid`), 'utf8'));
    expect(pid).toBeGreaterThan(0);
    expect(() => process.kill(pid, 0)).toThrow(/ESRCH/);
  }
}

it('prepares clients without starting services and runs two isolated project sessions', () => {
  configure({ checkout: scenario('checkout', false), returns: scenario('returns', true) });
  const generation = run('generate');
  expect(generation.status, generation.stderr).toBe(0);
  expect(existsSync(join(root, 'checkout-billing.pid'))).toBe(false);
  expect(existsSync(join(root, 'returns-orders.pid'))).toBe(false);
  checkTypes();
  const execution = run('test');
  expect(execution.status, execution.stdout + execution.stderr).toBe(0);
  for (const name of names) assertReleased(name);
}, 45_000);

it('closes both owned services if Express never becomes ready', () => {
  configure({ broken: scenario('broken', false, true) });
  const execution = run('test', 'broken');
  expect(execution.status, execution.stdout + execution.stderr).toBe(1);
  expect(execution.stderr).toContain('Service orders did not reach readiness');
  assertReleased('broken');
}, 35_000);

function generateCached(): void {
  const result = run('generate', 'cached');
  expect(result.status, result.stdout + result.stderr).toBe(0);
}

it('reuses unchanged Fiber analysis and repairs damaged artifacts', () => {
  const first = join(root, 'fiber-first');
  const second = join(root, 'fiber-second');
  cpSync(fiberRoot, first, { recursive: true });
  cpSync(fiberRoot, second, { recursive: true });
  const wrappers = [first, second].map((directory) => {
    const wrapper = join(root, `${directory === first ? 'first' : 'second'}-analyzer`);
    const count = `${wrapper}.count`;
    writeFileSync(wrapper, `#!/bin/sh\nprintf x >> '${count}'\nexec '${analyzer}' "$@"\n`);
    chmodSync(wrapper, 0o755);
    return { wrapper, count };
  });
  const project = scenario('cached', false);
  const billingService = project.services.billing;
  const orders = project.services.orders;
  const [firstWrapper, secondWrapper] = wrappers;
  if (
    !billingService ||
    billingService.source.kind !== 'fiber' ||
    !orders ||
    !firstWrapper ||
    !secondWrapper
  )
    throw new Error('Expected fixture services');
  const billingSource = billingService.source;
  configure({
    cached: {
      ...project,
      services: {
        orders,
        first: {
          ...billingService,
          source: { ...billingSource, root: first, analyzer: firstWrapper.wrapper },
        },
        second: {
          ...billingService,
          source: { ...billingSource, root: second, analyzer: secondWrapper.wrapper },
        },
      },
    },
  });
  const directory = join(root, '.luqu', 'cached');
  const manifest = join(directory, 'clients.json');
  const declarations = join(directory, 'clients.d.ts');
  const outputs = [manifest, declarations];
  const cachePath = (service: string) =>
    join(directory, `source-${createHash('sha256').update(service).digest('hex')}.json`);
  generateCached();
  const timestamps = outputs.map((path) => statSync(path).mtimeMs);
  const expressCacheTime = statSync(cachePath('orders')).mtimeMs;
  generateCached();
  expect(wrappers.map(({ count }) => readFileSync(count, 'utf8'))).toEqual(['x', 'x']);
  expect(outputs.map((path) => statSync(path).mtimeMs)).toEqual(timestamps);
  appendFileSync(join(first, 'main.go'), '\n// A non-semantic source change.\n');
  generateCached();
  expect(wrappers.map(({ count }) => readFileSync(count, 'utf8'))).toEqual(['xx', 'x']);
  expect(outputs.map((path) => statSync(path).mtimeMs)).toEqual(timestamps);
  expect(statSync(cachePath('orders')).mtimeMs).toBe(expressCacheTime);
  const added = join(first, 'extra.go');
  writeFileSync(added, 'package main\n');
  generateCached();
  rmSync(added);
  generateCached();
  expect(wrappers.map(({ count }) => readFileSync(count, 'utf8'))).toEqual(['xxxx', 'x']);
  expect(statSync(cachePath('orders')).mtimeMs).toBe(expressCacheTime);
  writeFileSync(cachePath('first'), '{');
  writeFileSync(manifest, 'corrupt');
  generateCached();
  expect(wrappers.map(({ count }) => readFileSync(count, 'utf8'))).toEqual(['xxxxx', 'x']);
  expect(JSON.parse(readFileSync(manifest, 'utf8')).project).toBe('cached');
  expect(statSync(declarations).mtimeMs).toBe(timestamps[1]);
}, 120_000);

it('emits deterministic OpenAPI for Express and Fiber services and refuses hand-written files', async () => {
  const project = scenario('spec', false);
  const orders = project.services.orders;
  const billingService = project.services.billing;
  if (!orders || !billingService) throw new Error('Expected fixture services');
  const emitting = {
    ...project,
    services: {
      orders: { ...orders, openapi: 'specs/orders.yaml' },
      billing: { ...billingService, openapi: 'specs/billing.yaml' },
    },
  };
  configure({ spec: emitting });
  const first = run('generate', 'spec');
  expect(first.status, first.stdout + first.stderr).toBe(0);
  const documents = ['orders', 'billing'].map((name) =>
    readFileSync(join(root, 'specs', `${name}.yaml`), 'utf8'),
  );
  for (const document of documents) expect(document).toMatch(/^# Generated by luqu\./);
  const second = run('generate', 'spec');
  expect(second.status, second.stdout + second.stderr).toBe(0);
  expect(
    ['orders', 'billing'].map((name) => readFileSync(join(root, 'specs', `${name}.yaml`), 'utf8')),
  ).toEqual(documents);
  const imported = await Promise.all(
    ['orders', 'billing'].map((name) =>
      importOpenApi(join(root, 'specs', `${name}.yaml`), { roots: [root] }),
    ),
  );
  expect(
    imported.map((contract) =>
      contract.operations.map((item) => `${item.id} ${item.method} ${item.path}`),
    ),
  ).toEqual([['create POST /api/submit'], ['byEmail POST /api/strict']]);
  const handWritten = join(root, 'specs', 'hand.yaml');
  writeFileSync(handWritten, 'openapi: 3.1.0\n');
  configure({
    spec: {
      ...emitting,
      services: { ...emitting.services, orders: { ...orders, openapi: 'specs/hand.yaml' } },
    },
  });
  const refused = run('generate', 'spec');
  expect(refused.status).toBe(1);
  expect(refused.stderr).toContain('Refusing to overwrite specs/hand.yaml');
  expect(readFileSync(handWritten, 'utf8')).toBe('openapi: 3.1.0\n');
}, 45_000);

it('checks generated files without writing and reports drift', async () => {
  const project = scenario('checked', false);
  const orders = project.services.orders;
  if (!orders) throw new Error('Expected fixture service');
  const spec = join(root, 'specs', 'checked.yaml');
  configure({
    checked: {
      ...project,
      services: { ...project.services, orders: { ...orders, openapi: 'specs/checked.yaml' } },
    },
  });
  const directory = join(root, '.luqu', 'checked');
  const missing = run('generate', '--check', 'checked');
  expect(missing.status).toBe(1);
  expect(missing.stderr).toContain('.luqu/checked/clients.json');
  expect(missing.stderr).toContain('.luqu/checked/clients.d.ts');
  expect(missing.stderr).toContain('specs/checked.yaml');
  expect(existsSync(directory)).toBe(false);
  expect(existsSync(spec)).toBe(false);
  const generated = run('generate', 'checked');
  expect(generated.status, generated.stdout + generated.stderr).toBe(0);
  const files = ['clients.json', 'clients.d.ts'].map((name) => join(directory, name));
  const before = files.map((path) => statSync(path).mtimeMs);
  const fresh = run('generate', '--check', 'checked');
  expect(fresh.status, fresh.stdout + fresh.stderr).toBe(0);
  expect(fresh.stdout).toContain('Up to date: checked');
  writeFileSync(files[1] ?? '', 'corrupt');
  const stale = run('generate', '--check', 'checked');
  expect(stale.status).toBe(1);
  expect(stale.stderr).toContain('.luqu/checked/clients.d.ts');
  expect(stale.stderr).not.toContain('clients.json');
  appendFileSync(spec, '# edited\n');
  expect(readFileSync(files[1] ?? '', 'utf8')).toBe('corrupt');
  expect(statSync(files[0] ?? '').mtimeMs).toBe(before[0]);
  const { checkProjects } = await import('luqu/cli');
  expect(await checkProjects({ cwd: root, project: 'checked' })).toEqual([
    { project: 'checked', stale: ['.luqu/checked/clients.d.ts', 'specs/checked.yaml'] },
  ]);
  expect(run('generate', '--check', '--check').stderr).toContain('Usage: luqu');
  expect(run('test', '--check').stderr).toContain('Usage: luqu');
}, 45_000);
