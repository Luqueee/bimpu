import path from 'node:path';
import { expect, it } from 'vitest';
import { checkModuleEdge } from '../../src/validation/edge-policy';
import type { EdgeContext } from '../../src/validation/edge-policy';

it('requires registered module dependencies even through package barrels', () => {
  const root = path.resolve('/workspace');
  const context: EdgeContext = {
    root,
    options: {},
    diagnostics: [],
    registry: {
      version: 1,
      packages: [
        {
          name: '@example/source',
          path: 'packages/source',
          profile: 'adapter',
          dependencies: ['@example/target'],
          entryPoints: ['packages/source/src/index.ts'],
          modules: ['source/client'],
        },
        {
          name: '@example/target',
          path: 'packages/target',
          profile: 'contracts',
          dependencies: [],
          entryPoints: ['packages/target/src/index.ts'],
          modules: ['target/http'],
        },
      ],
      modules: [
        {
          id: 'source/client',
          package: '@example/source',
          path: 'packages/source/src/client',
          entryPoints: ['packages/source/src/client/index.ts'],
          allowedModules: [],
        },
        {
          id: 'target/http',
          package: '@example/target',
          path: 'packages/target/src/http',
          entryPoints: ['packages/target/src/http/index.ts'],
          allowedModules: [],
        },
      ],
      externalDependencies: [],
    },
  };
  const edge = {
    file: path.join(root, 'packages/source/src/client/create.ts'),
    target: path.join(root, 'packages/target/src/index.ts'),
    specifier: '@example/target',
    owners: ['target/http'],
  };
  checkModuleEdge(edge, context);
  expect(context.diagnostics.map((item) => item.ruleId)).toEqual(['MODULE-001']);
  context.diagnostics.length = 0;
  const source = context.registry.modules[0];
  if (!source) throw new Error('missing fixture');
  source.allowedModules.push('target/http');
  checkModuleEdge(edge, context);
  expect(context.diagnostics).toEqual([]);
  checkModuleEdge(
    {
      ...edge,
      target: path.join(root, 'packages/source/src/index.ts'),
      specifier: '@example/source',
    },
    context,
  );
  expect(context.diagnostics.map((item) => item.ruleId)).toEqual(['MODULE-002']);
});
