import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { apiDrift, apiReports } from '../../src/api/api-report';

const roots: string[] = [];
function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), 'luqu-api-'));
  roots.push(root);
  function put(path: string, value: string): void {
    const target = join(root, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, value);
  }
  put('package.json', JSON.stringify({ workspaces: ['packages/example'] }));
  put(
    'packages/example/package.json',
    JSON.stringify({
      name: 'example',
      exports: { '.': { types: './dist/index.d.ts' }, './extra': { types: './dist/extra.d.ts' } },
    }),
  );
  put('packages/example/dist/index.d.ts', "export type { Value } from './value.js';\n");
  put('packages/example/dist/value.d.ts', 'export interface Value { value: string }\n');
  put('packages/example/dist/extra.d.ts', 'export declare const extra: number;\n');
  return root;
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

it('reports each public entry and detects declaration drift without changing baselines', () => {
  const root = fixture();
  const reports = apiReports(root);
  expect(reports.map((report) => report.baseline)).toEqual([
    'packages/example/etc/index.api.md',
    'packages/example/etc/extra.api.md',
  ]);
  expect(reports[0]?.content).toContain('export interface Value { value: string }');
  expect(apiDrift(root, reports)).toHaveLength(2);
  for (const report of reports) {
    const path = join(root, report.baseline);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, report.content);
  }
  expect(apiDrift(root, apiReports(root))).toEqual([]);
  writeFileSync(
    join(root, 'packages/example/dist/value.d.ts'),
    'export interface Value { value: number }\n',
  );
  expect(apiDrift(root, apiReports(root))).toEqual([
    'API report drift: packages/example/etc/index.api.md',
  ]);
});

it('rejects missing declarations and obsolete reports', () => {
  const root = fixture();
  const reports = apiReports(root);
  const stale = join(root, 'packages/example/etc/removed.api.md');
  mkdirSync(dirname(stale), { recursive: true });
  writeFileSync(stale, 'old');
  expect(apiDrift(root, reports)).toContain(
    'Obsolete API baseline: packages/example/etc/removed.api.md',
  );
  rmSync(join(root, 'packages/example/dist/value.d.ts'));
  expect(() => apiReports(root)).toThrow();
});

it('fences declarations that contain code blocks with a longer fence', () => {
  const root = fixture();
  writeFileSync(
    join(root, 'packages/example/dist/extra.d.ts'),
    '/**\n * ```ts\n * extra();\n * ```\n */\nexport declare const extra: number;\n',
  );
  const content = apiReports(root)[1]?.content ?? '';
  expect(content).toContain('````text\n/**');
  expect(content).toContain('export declare const extra: number;\n````');
});
