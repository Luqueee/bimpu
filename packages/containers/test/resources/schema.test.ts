import { expect, it } from 'vitest';
import { checkResourceSpec, defineContainerResource, postgres } from '../../src/resources';

const introspect = async () => ({});
const base = {
  name: 'probe',
  defaultImage: 'probe:1',
  defaultPort: 1234,
  outputs: ['url'] as const,
  build: () => ({ ready: { exec: ['ping'] }, expose: { url: () => 'probe://x' } }),
};

it('only adds schema when introspection is supported', async () => {
  expect(defineContainerResource(base)()).not.toHaveProperty('schema');
  const schema = defineContainerResource({ ...base, introspect })().schema;
  expect(await schema?.introspect({}, new AbortController().signal)).toEqual({});
  const command = ['migrate', 'up'];
  expect(postgres({ migrate: command }).schema?.migrate).toEqual(command);
  expect(postgres().schema).not.toHaveProperty('migrate');
  expect(schema).not.toHaveProperty('client');
  expect(postgres().schema).toHaveProperty('client');
  expect(
    defineContainerResource({
      ...base,
      client: async () => {
        throw new Error('unused');
      },
    })(),
  ).not.toHaveProperty('schema');
});

it('forwards outputs and schema to the client of an introspectable spec', async () => {
  const expected = new Error('client called');
  const client = async (outputs: Readonly<Record<string, string>>, schema: unknown) => {
    expect(outputs).toEqual({ url: 'probe://x' });
    expect(schema).toEqual({ tables: { columns: {}, primaryKey: [] } });
    throw expected;
  };
  const source = defineContainerResource({ ...base, introspect, client })().schema;
  await expect(
    source?.client?.({ url: 'probe://x' }, { tables: { columns: {}, primaryKey: [] } }),
  ).rejects.toBe(expected);
});

it('checks migration commands for introspectable specs', () => {
  expect(
    checkResourceSpec({ ...base, introspect, build: () => ({ ...base.build(), migrate: [] }) }),
  ).toContain('build().migrate must be a non-empty array of strings');
});
