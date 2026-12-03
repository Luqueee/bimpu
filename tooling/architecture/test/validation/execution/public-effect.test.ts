import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { publicEffectDiagnostics } from '../../../src/validation/project-rules/public-effect';
import type { Registry } from '../../../src/validation/registry/model';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
function fixture(entry: string, implementation = ''): { root: string; registry: Registry } {
  const root = mkdtempSync(path.join(os.tmpdir(), 'public-effect-'));
  roots.push(root);
  mkdirSync(path.join(root, 'src'));
  writeFileSync(path.join(root, 'src/index.ts'), entry);
  writeFileSync(path.join(root, 'src/implementation.ts'), implementation);
  return {
    root,
    registry: {
      version: 1,
      packages: [
        { name: 'test', path: '.', dependencies: [], entryPoints: ['src/index.ts'], modules: [] },
      ],
      modules: [],
      externalDependencies: [],
    },
  };
}

it('rejects direct Effect exports and types through named public re-exports', () => {
  const { root, registry } = fixture(
    "export { Effect as Runtime } from 'effect';\nexport type { Result } from './implementation';",
    "import type { Effect as E } from 'effect';\nexport type Result = E.Effect<string>;",
  );
  const diagnostics = publicEffectDiagnostics(root, registry);
  expect(diagnostics.map((item) => item.ruleId)).toEqual(['EFFECT-002', 'EFFECT-002']);
  expect(diagnostics[0]?.message).toContain('framework-neutral');
  expect(diagnostics[1]?.path).toBe('src/implementation.ts');
});

it('rejects aliases and import types but leaves unexported internals and function bodies alone', () => {
  const { root, registry } = fixture(
    "import { Effect as E } from 'effect';\nexport { E as Runtime };\nexport type Result = import('effect/Effect').Effect<string>;\nexport function value(): string { return E.runSync(E.succeed('ok')); }\ntype Internal = E.Effect<string>;",
  );
  expect(publicEffectDiagnostics(root, registry).map((item) => item.line)).toEqual([2, 3]);
});

it('ignores unexported implementations and module entries not registered as package entries', () => {
  const { root, registry } = fixture(
    "export { value } from './implementation';",
    "import { Effect } from 'effect';\nexport function value(): Promise<string> { return Effect.runPromise(Effect.succeed('ok')); }\nexport type Internal = Effect.Effect<string>;",
  );
  expect(publicEffectDiagnostics(root, registry)).toEqual([]);
});

it('follows locally imported aliases and ignores property names matching an Effect import', () => {
  const { root, registry } = fixture(
    "import { exposed as alias } from './implementation';\nexport { alias };",
    "import type { Effect } from 'effect';\nexport type exposed = { Effect: string; value: Effect.Effect<string> };",
  );
  expect(publicEffectDiagnostics(root, registry).map((item) => item.path)).toEqual([
    'src/implementation.ts',
  ]);
  writeFileSync(
    path.join(root, 'src/implementation.ts'),
    "import type { Effect } from 'effect';\nexport type exposed = { Effect: string };",
  );
  expect(publicEffectDiagnostics(root, registry)).toEqual([]);
});
