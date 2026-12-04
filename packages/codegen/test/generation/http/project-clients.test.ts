import { expect, it } from 'vitest';
import type { PortableHttpContract, PortableHttpOperation } from '@bimpu/contracts';
import { generateProjectClients } from '../../../src/generation/http/project-clients';

const source = 'root0/api.go';
const schema = `${source}#/string`;
const header = (name: string, required: boolean) => ({
  name,
  required,
  in: 'header' as const,
  schema,
});
const operation = (
  id: string,
  parameters: PortableHttpOperation['parameters'],
  required?: boolean,
): PortableHttpOperation => ({
  id,
  method: 'POST',
  path: '/run',
  parameters,
  responses: [{ status: 200, schema }],
  source,
  pointer: `/${id}`,
  ...(required !== undefined && { requestBody: { required, schema } }),
});
const contract = (operations: readonly PortableHttpOperation[]): PortableHttpContract => ({
  version: 1,
  protocol: 'http',
  sources: [{ id: source, sha256: 'a'.repeat(64) }],
  schemas: [{ id: schema, source, pointer: '/string', schema: { type: 'string' } }],
  operations,
});

it('generates header aliases and preserves required and optional inputs', async () => {
  const generated = await generateProjectClients('demo', {
    api: contract([
      operation('bodyAndOptionalHeader', [header('X-Token', false)], true),
      operation('optionalOnly', [header('X-Optional', false)]),
      operation('requiredHeader', [header('X-Token', true)], false),
      operation('withoutInput', []),
    ]),
  });
  const manifest: unknown = JSON.parse(generated.manifest);
  expect(manifest).toMatchObject({
    services: {
      api: {
        operations: [
          { headers: [{ name: 'X-Token', required: false, schema: 'schema0' }] },
          { headers: [{ name: 'X-Optional', required: false, schema: 'schema0' }] },
          { headers: [{ name: 'X-Token', required: true, schema: 'schema0' }] },
          { id: 'withoutInput' },
        ],
      },
    },
  });
  expect(manifest).not.toHaveProperty('services.api.operations.3.headers');
  expect(generated.declarations).toContain(
    `"bodyAndOptionalHeader": (input: { body: BimpuService0Operation0.GeneratedTypes['body']; headers?: BimpuService0Operation0.GeneratedTypes['headers'] }`,
  );
  expect(generated.declarations).toContain(
    `"optionalOnly": (input?: { headers?: BimpuService0Operation1.GeneratedTypes['headers'] }`,
  );
  expect(generated.declarations).toContain(
    `"requiredHeader": (input: { body?: BimpuService0Operation2.GeneratedTypes['body']; headers: BimpuService0Operation2.GeneratedTypes['headers'] }`,
  );
  expect(generated.declarations).toContain('"withoutInput": (input?: undefined');
  expect(generated.declarations).toMatch(/"X-Token": \w+\s*\n/);
  expect(generated.declarations).toMatch(/"X-Optional"\?: \w+\s*\n/);
});

it('still rejects query parameters', async () => {
  await expect(
    generateProjectClients('demo', {
      api: contract([operation('query', [{ ...header('q', false), in: 'query' }])]),
    }),
  ).rejects.toThrow('Unsupported project client operation');
});
