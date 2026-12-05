import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it } from 'vitest';
import type { Registry } from '../../src/validation/registry/model';
import { configPolicyDiagnostics } from '../../src/validation/project-rules/config-policy';
import { sourceEscapeDiagnostics } from '../../src/validation/project-rules/source-escape';
import { separationDiagnostics } from '../../src/validation/separation';

const roots: string[] = [];
const registry: Registry = {
  version: 1,
  packages: [
    { name: '@luqu/core', path: 'packages/core', dependencies: [], entryPoints: [], modules: [] },
  ],
  modules: [],
  externalDependencies: [],
};
function fixture(files: string[]): string {
  const root = mkdtempSync(path.join(os.tmpdir(), 'luqu-config-policy-'));
  roots.push(root);
  for (const file of files) {
    const absolute = path.join(root, file);
    mkdirSync(path.dirname(absolute), { recursive: true });
    writeFileSync(absolute, '{}');
  }
  return root;
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

it('permits central and registered project configurations, ignoring installed or generated files', () => {
  const root = fixture([
    '.oxlintrc.json',
    '.oxfmtrc.json',
    'tsconfig.json',
    'tsconfig.base.json',
    'packages/core/tsconfig.json',
    'packages/core/typetest/tsconfig.json',
    'tests/distribution/tsconfig.json',
    'node_modules/dependency/.oxlintrc.json',
    'packages/core/dist/tsconfig.json',
  ]);
  expect(configPolicyDiagnostics(root, registry)).toEqual([]);
});

it('allows a registered tooling project config but rejects an unregistered one', () => {
  const root = fixture(['tooling/example/tsconfig.json', 'tooling/rogue/tsconfig.json']);
  const diagnostics = configPolicyDiagnostics(root, {
    ...registry,
    toolingRoots: ['tooling/example/src'],
  });
  expect(diagnostics.map((item) => item.path)).toEqual(['tooling/rogue/tsconfig.json']);
});

it('rejects nested lint and formatter overrides and unauthorized project configurations', () => {
  const files = [
    'packages/core/src/.oxlintrc.json',
    'packages/core/.oxfmtrc.json',
    'packages/core/src/oxlint.config.ts',
    'packages/core/src/tsconfig.json',
    'packages/core/tsconfig.loose.json',
    'packages/unknown/tsconfig.json',
  ];
  const root = fixture(files);
  expect(
    configPolicyDiagnostics(root, registry)
      .map((item) => item.path)
      .toSorted(),
  ).toEqual(files.toSorted());
});

it('reports symlinks masked by excluded directory names and hidden source in excluded directories', () => {
  const root = fixture(['packages/core/src/.git/hidden.ts', 'outside/value.ts']);
  symlinkSync(path.join(root, 'outside'), path.join(root, 'packages/core/src/dist'));
  expect(sourceEscapeDiagnostics(root)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ ruleId: 'STRUCT-007', path: 'packages/core/src/.git/hidden.ts' }),
      expect.objectContaining({ ruleId: 'STRUCT-004', path: 'packages/core/src/dist' }),
    ]),
  );
});

it('rejects ordinary repository symlinks and hidden source while allowing ordinary source', () => {
  const root = fixture(['packages/core/src/value.ts', 'packages/core/src/.hidden/value.ts']);
  symlinkSync(
    path.join(root, 'packages/core/src/value.ts'),
    path.join(root, 'packages/core/src/link.ts'),
  );
  const diagnostics = separationDiagnostics(
    root,
    [path.join(root, 'packages/core/src/value.ts')],
    registry,
  );
  expect(diagnostics).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ ruleId: 'STRUCT-007', path: 'packages/core/src/.hidden/value.ts' }),
      expect.objectContaining({ ruleId: 'STRUCT-004', path: 'packages/core/src/link.ts' }),
    ]),
  );
  expect(diagnostics.some((item) => item.path === 'packages/core/src/value.ts')).toBe(false);
});

it('allows only registered test roots and designated root test categories', () => {
  const allowed = [
    'packages/core/test/feature/value.test.ts',
    'packages/core/typetest/value.test-d.ts',
    'tooling/check/test/value.test.ts',
    'tooling/check/typetest/value.test-d.ts',
    'tests/generation/fiber/shared-request/generate.test.ts',
    'tests/generation/fiber/shared-request/app/client.ts',
    'tests/projects/lifecycle/services/service.ts',
    'tests/projects/checkout/services/billing/client.ts',
    'tests/http/go-consumer/server/client.ts',
    'tests/distribution/value.test.ts',
  ];
  const rejected = [
    'packages/core/nested/test/value.test.ts',
    'packages/core/nested/typetest/value.test-d.ts',
    'packages/unknown/test/value.test.ts',
    'tooling/unknown/test/value.test.ts',
    'tests/unknown/value.test.ts',
    'tests/projects/value.test-d.ts',
    'tests/integration/value.test.ts',
    'tests/conformance/value.test.ts',
    'tests/fixtures/value.ts',
    'tests/e2e/value.test.ts',
  ];
  const root = fixture([...allowed, ...rejected]);
  const diagnostics = separationDiagnostics(root, [], {
    ...registry,
    toolingRoots: ['tooling/check/src'],
  }).filter((item) => item.ruleId === 'STRUCT-005');
  expect(diagnostics.map((item) => item.path).toSorted()).toEqual(rejected.toSorted());
});

it('lets examples keep their own sources and tests, but not hide them', () => {
  const root = fixture([
    'examples/object/luqu.config.ts',
    'examples/object/users.test.ts',
    'examples/.hidden/value.ts',
    'scripts/value.ts',
  ]);
  const diagnostics = separationDiagnostics(root, [], registry);
  expect([...new Set(diagnostics.map((item) => item.path))].toSorted()).toEqual([
    'examples/.hidden/value.ts',
    'scripts/value.ts',
  ]);
});
