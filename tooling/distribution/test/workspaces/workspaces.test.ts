import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { distributionPackages, packageClosure } from '../../src/workspaces/workspaces';

const roots: string[] = [];
function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), 'bimpu-workspaces-'));
  roots.push(root);
  function put(path: string, value: unknown): void {
    const target = join(root, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, JSON.stringify(value));
  }
  put('package.json', { workspaces: ['packages/app', 'packages/core'] });
  put('tooling/policies/registry.json', {
    packages: [
      {
        name: 'app',
        path: 'packages/app',
        dependencies: ['core'],
        entryPoints: ['packages/app/src/index.ts'],
      },
      {
        name: 'core',
        path: 'packages/core',
        dependencies: [],
        entryPoints: ['packages/core/src/index.ts'],
      },
    ],
  });
  put('packages/app/package.json', {
    name: 'app',
    dependencies: { core: 'workspace:*' },
    exports: { '.': { types: './dist/index.d.ts', import: './dist/index.js' } },
  });
  put('packages/core/package.json', {
    name: 'core',
    exports: { '.': { types: './dist/index.d.ts', import: './dist/index.js' } },
  });
  return root;
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

it('orders registered workspace dependencies before their consumers', () => {
  expect(distributionPackages(fixture()).map((item) => item.name)).toEqual(['core', 'app']);
});
it('rejects workspace packages missing from the registry', () => {
  const root = fixture();
  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({ workspaces: ['packages/app', 'packages/core', 'packages/extra'] }),
  );

  expect(() => distributionPackages(root)).toThrow();
});
it('installs only the facade and its transitive dependencies for isolation', () => {
  const packages = distributionPackages(fixture());
  expect(packageClosure(packages, 'core').map((item) => item.name)).toEqual(['core']);
  expect(packageClosure(packages, 'app').map((item) => item.name)).toEqual(['core', 'app']);
  expect(() => packageClosure(packages, 'missing')).toThrow();
});
it('rejects dependency mismatches and unregistered public entries', () => {
  const root = fixture();
  const manifest = join(root, 'packages/app/package.json');
  writeFileSync(
    manifest,
    JSON.stringify({
      name: 'app',
      exports: { '.': { types: './dist/index.d.ts', import: './dist/index.js' } },
    }),
  );
  expect(() => distributionPackages(root)).toThrow();
  writeFileSync(
    manifest,
    JSON.stringify({
      name: 'app',
      dependencies: { core: 'workspace:*' },
      exports: {
        '.': { types: './dist/index.d.ts', import: './dist/index.js' },
        './extra': { types: './dist/extra.d.ts', import: './dist/extra.js' },
      },
    }),
  );
  expect(() => distributionPackages(root)).toThrow();
});

it('rejects unsupported export conditions instead of silently omitting consumers', () => {
  const root = fixture();
  writeFileSync(
    join(root, 'packages/core/package.json'),
    JSON.stringify({
      name: 'core',
      exports: {
        '.': { types: './dist/index.d.ts', import: './dist/index.js', require: './dist/index.cjs' },
      },
    }),
  );
  expect(() => distributionPackages(root)).toThrow();
});
