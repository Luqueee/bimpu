import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { importOpenApi } from '../../../src/importers/openapi';

it('imports shared external references and a recursive schema graph', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bimpu-openapi-'));
  try {
    await writeFile(
      join(root, 'shared.json'),
      JSON.stringify({
        Id: { type: 'string' },
        Node: { type: 'object', properties: { next: { $ref: '#/Node' } } },
      }),
    );
    await writeFile(
      join(root, 'api.json'),
      JSON.stringify({
        openapi: '3.1.0',
        paths: {
          '/{first}/{second}': {
            get: {
              operationId: 'getNode',
              parameters: ['first', 'second'].map((name) => ({
                name,
                in: 'path',
                required: true,
                schema: { $ref: 'shared.json#/Id' },
              })),
              responses: {
                200: {
                  description: 'ok',
                  content: { 'application/json': { schema: { $ref: 'shared.json#/Node' } } },
                },
              },
            },
          },
        },
      }),
    );
    const contract = await importOpenApi(join(root, 'api.json'), { roots: [root] });
    const sharedId = 'root0/shared.json#/Id';
    expect(contract.sources.map((source) => source.id)).toEqual([
      'root0/api.json',
      'root0/shared.json',
    ]);
    const parameters = contract.operations[0]?.parameters ?? [];
    expect(parameters).toHaveLength(2);
    for (const parameter of parameters) {
      expect(contract.schemas.find((schema) => schema.id === parameter.schema)?.schema).toEqual({
        $ref: sharedId,
      });
    }
    expect(contract.schemas.filter((schema) => schema.id === sharedId)).toHaveLength(1);
    expect(
      contract.schemas.find((schema) => schema.id === 'root0/shared.json#/Node')?.schema,
    ).toEqual({
      type: 'object',
      properties: { next: { $ref: 'root0/shared.json#/Node' } },
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('rejects references through symlinks outside permitted roots', async () => {
  const base = await mkdtemp(join(tmpdir(), 'bimpu-openapi-'));
  const root = join(base, 'root');
  try {
    await mkdir(root);
    await writeFile(join(base, 'outside.json'), JSON.stringify({ type: 'string' }));
    await symlink(join(base, 'outside.json'), join(root, 'linked.json'));
    await writeFile(
      join(root, 'api.json'),
      JSON.stringify({
        openapi: '3.1.0',
        paths: {
          '/{id}': {
            get: {
              operationId: 'getItem',
              parameters: [
                { name: 'id', in: 'path', required: true, schema: { $ref: 'linked.json' } },
              ],
              responses: { 200: { description: 'ok' } },
            },
          },
        },
      }),
    );
    await expect(importOpenApi(join(root, 'api.json'), { roots: [root] })).rejects.toThrow(
      'outside permitted roots',
    );
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});
