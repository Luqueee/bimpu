import { expect, it } from 'vitest';
import type { PortableHttpContract, PortableHttpOperation } from '@luqu/contracts';
import { generateProjectClients } from '../../../src/generation/http/project-clients';
import { decodeContract } from '../../../src/generation/http/portable';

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
    `"bodyAndOptionalHeader": (input: { body: LuquService0Operation0.GeneratedTypes['body']; headers?: LuquService0Operation0.GeneratedTypes['headers'] }`,
  );
  expect(generated.declarations).toContain(
    `"optionalOnly": (input?: { headers?: LuquService0Operation1.GeneratedTypes['headers'] }`,
  );
  expect(generated.declarations).toContain(
    `"requiredHeader": (input: { body?: LuquService0Operation2.GeneratedTypes['body']; headers: LuquService0Operation2.GeneratedTypes['headers'] }`,
  );
  expect(generated.declarations).toContain('"withoutInput": (input?: undefined');
  expect(generated.declarations).toMatch(/"X-Token": \w+\s*\n/);
  expect(generated.declarations).toMatch(/"X-Optional"\?: \w+\s*\n/);
});

it('generates path and query manifest entries and input types', async () => {
  const generated = await generateProjectClients('demo', {
    api: contract([
      {
        ...operation('query', [
          { name: 'id', in: 'path', required: true, schema },
          { name: 'q', in: 'query', required: false, schema, style: 'form', explode: true },
        ]),
        method: 'GET',
        path: '/users/{id}',
      },
    ]),
  });
  expect(JSON.parse(generated.manifest)).toMatchObject({
    services: {
      api: {
        operations: [
          {
            method: 'GET',
            params: [{ name: 'id', schema: 'schema0' }],
            query: [{ name: 'q', required: false, schema: 'schema0' }],
          },
        ],
      },
    },
  });
  expect(generated.declarations).toContain(
    `"query": (input: { path: LuquService0Operation0.GeneratedTypes['path']; query?: LuquService0Operation0.GeneratedTypes['query'] }`,
  );
});

it('rejects invalid project operations with the operation id', async () => {
  const base = operation('invalid', []);
  for (const invalid of [
    { ...base, method: 'DELETE' as const, requestBody: { required: true, schema } },
    { ...base, path: '/users/{id}' },
    { ...base, path: '/users/../x' },
    { ...base, path: '/users//x' },
    {
      ...base,
      path: '/users/{id}/{id}',
      parameters: [{ name: 'id', in: 'path' as const, required: true, schema }],
    },
    { ...base, method: 'GET' as const, requestBody: { required: true, schema } },
    { ...base, parameters: [header('X', true), header('x', false)] },
  ]) {
    await expect(generateProjectClients('demo', { api: contract([invalid]) })).rejects.toThrow(
      'invalid',
    );
  }
  expect(() =>
    decodeContract(
      {
        ...contract([base]),
        operations: [
          {
            ...base,
            parameters: [{ name: 'q', in: 'query', required: false, schema, style: 'deepObject' }],
          },
        ],
      },
      true,
    ),
  ).toThrow('invalid');
  expect(() =>
    decodeContract(
      {
        ...contract([base]),
        operations: [
          { ...base, parameters: [{ name: 'session', in: 'cookie', required: false, schema }] },
        ],
      },
      true,
    ),
  ).toThrow('invalid');
});
