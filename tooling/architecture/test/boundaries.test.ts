import { mkdtempSync, mkdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { validateArchitecture } from '../src/check';

const roots: string[] = [];
function fixture(files: Record<string, string>, policy?: { tests?: unknown }): string {
  const root = mkdtempSync(path.join(os.tmpdir(), 'bimpu-boundaries-'));
  roots.push(root);
  const write = (file: string, value: unknown): void => {
    const target = path.join(root, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, typeof value === 'string' ? value : JSON.stringify(value));
  };
  write('tooling/policies/policy.json', {
    version: 1,
    production: {
      maxFilesPerDirectory: 8,
      maxSubdirectories: 6,
      maxEntriesPerDirectory: 10,
      maxFeatureDepth: 4,
      maxFileLines: 250,
      maxFunctionLines: 50,
      maxComplexity: 10,
      maxNesting: 3,
      maxParameters: 4,
    },
    tests: policy
      ? policy.tests
      : {
          maxFilesPerDirectory: 8,
          maxSubdirectories: 6,
          maxEntriesPerDirectory: 10,
          maxFeatureDepth: 4,
        },
    dependencies: {
      defaultPolicy: 'deny',
      allowCycles: false,
      allowNonLiteralDynamicImports: false,
    },
    barrels: { allowWildcard: false, allowExecutableStatements: false, allowDefaultExport: false },
    exceptions: 'exceptions.json',
  });
  write('tooling/policies/exceptions.json', []);
  write('tooling/policies/registry.json', {
    version: 1,
    packages: [
      {
        name: '@bimpu/core',
        path: 'packages/core',
        dependencies: [],
        entryPoints: ['packages/core/src/index.ts'],
        modules: ['core', 'feature'],
      },
    ],
    modules: [
      {
        id: 'core',
        package: '@bimpu/core',
        path: 'packages/core/src',
        entryPoints: ['packages/core/src/index.ts'],
        allowedModules: ['feature'],
      },
      {
        id: 'feature',
        package: '@bimpu/core',
        path: 'packages/core/src/feature',
        entryPoints: ['packages/core/src/feature/index.ts'],
        allowedModules: [],
      },
    ],
    externalDependencies: ['fixture-lib'],
  });
  write('packages/core/package.json', {
    name: '@bimpu/core',
    exports: { '.': { types: './dist/index.d.ts', import: './dist/index.js' } },
  });
  write('tsconfig.json', {
    compilerOptions: {
      module: 'ESNext',
      moduleResolution: 'Bundler',
      baseUrl: '.',
      paths: { '@private': ['packages/core/src/feature/value'] },
    },
  });
  write('packages/core/src/index.ts', "export type { Value } from './feature';");
  write('packages/core/src/feature/index.ts', "export type { Value } from './value';");
  write('packages/core/src/feature/value.ts', 'export type Value = string;');
  for (const [file, contents] of Object.entries(files)) write(file, contents);
  return root;
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

it('rejects missing, unknown, and invalid test policy fields', () => {
  for (const tests of [
    undefined,
    { maxFilesPerDirectory: 8 },
    {
      maxFilesPerDirectory: 8,
      maxSubdirectories: 6,
      maxEntriesPerDirectory: 10,
      maxFeatureDepth: 4,
      extra: 1,
    },
    {
      maxFilesPerDirectory: -1,
      maxSubdirectories: 6,
      maxEntriesPerDirectory: 10,
      maxFeatureDepth: 4,
    },
    {
      maxFilesPerDirectory: 8,
      maxSubdirectories: 6,
      maxEntriesPerDirectory: 10,
      maxFeatureDepth: 1.5,
    },
  ]) {
    expect(validateArchitecture(fixture({}, { tests }))).toEqual(
      expect.arrayContaining([expect.objectContaining({ ruleId: 'POLICY-001' })]),
    );
  }
});

it('accepts registered feature entries and rejects private alias imports', () => {
  expect(validateArchitecture(fixture({}))).toEqual([]);
  const root = fixture({ 'packages/core/src/index.ts': "export type { Value } from '@private';" });
  expect(validateArchitecture(root)).toEqual(
    expect.arrayContaining([expect.objectContaining({ ruleId: 'MODULE-002', actual: '@private' })]),
  );
});
it('includes import type expressions in cycle and boundary checks', () => {
  const root = fixture({
    'packages/core/src/feature/value.ts': "export type Value = import('../other').Other;",
    'packages/core/src/other.ts': "export type Other = import('./feature/value').Value;",
  });
  const rules = validateArchitecture(root).map((item) => item.ruleId);
  expect(rules).toEqual(expect.arrayContaining(['DEPS-006', 'MODULE-001', 'MODULE-002']));
});
it('rejects hidden sources, suppressions in tests, default exports and catch-all names', () => {
  const root = fixture({
    '.hidden/rogue.ts': 'export {};',
    'packages/core/test/value.test.ts': '// @ts-ignore\nexport {};',
    'packages/core/src/utils/value.ts': 'export default 1;',
  });
  const rules = validateArchitecture(root).map((item) => item.ruleId);
  expect(rules).toEqual(
    expect.arrayContaining(['STRUCT-007', 'POLICY-001', 'EXPORT-002', 'NAME-001']),
  );
});
it('rejects unregistered manifest exports and symlinked source roots', () => {
  const root = fixture({
    'packages/core/package.json': JSON.stringify({
      name: '@bimpu/core',
      exports: { './*': './src/*' },
    }),
  });
  const source = path.join(root, 'packages/core/src');
  const moved = path.join(root, 'packages/core/actual');
  // Keep the link target inside the package to exercise symlink rejection, not traversal.
  renameSync(source, moved);
  symlinkSync(moved, source);
  const rules = validateArchitecture(root).map((item) => item.ruleId);
  expect(rules).toEqual(expect.arrayContaining(['EXPORT-004', 'STRUCT-004', 'REGISTRY-001']));
});

it('rejects fixture placement in production and production example imports', () => {
  const root = fixture({
    'packages/core/src/feature/fixtures/value.ts': 'export const value = true;',
    'packages/core/src/feature/value.ts':
      "export type Value = typeof import('../../../examples/example').value;",
    'packages/examples/example.ts': 'export const value = true;',
  });
  const rules = validateArchitecture(root).map((item) => item.ruleId);
  expect(rules).toEqual(expect.arrayContaining(['STRUCT-006', 'MODULE-003']));
});

it('requires external imports in production dependencies', () => {
  const files = {
    'packages/core/src/feature/value.ts':
      "import type { Value } from 'fixture-lib'; export type { Value };",
    'node_modules/fixture-lib/index.d.ts': 'export type Value = string;',
  };
  const missing = validateArchitecture(fixture(files));
  expect(missing).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ ruleId: 'DEPS-005', actual: 'fixture-lib' }),
    ]),
  );
  const declared = fixture({
    ...files,
    'packages/core/package.json': JSON.stringify({
      name: '@bimpu/core',
      dependencies: { 'fixture-lib': '1.0.0' },
      exports: { '.': { types: './dist/index.d.ts', import: './dist/index.js' } },
    }),
  });
  expect(validateArchitecture(declared)).toEqual([]);
});

it('allows documented negative type assertions only in type tests', () => {
  const root = fixture({
    'packages/core/typetest/value.test-d.ts':
      '// @ts-expect-error -- string is not a number\nconst value: number = "x";',
    'packages/core/typetest/undocumented.test-d.ts':
      '// @ts-expect-error\nconst value: number = "x";',
    'packages/core/test/value.test.ts':
      '// @ts-expect-error -- not a type test\nconst value: number = "x";',
  });
  const violations = validateArchitecture(root).filter((item) => item.ruleId === 'POLICY-001');
  expect(violations.map((item) => item.path)).toEqual([
    'packages/core/test/value.test.ts',
    'packages/core/typetest/undocumented.test-d.ts',
  ]);
});
