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
});

it('checks migration commands for introspectable specs', () => {
  expect(
    checkResourceSpec({ ...base, introspect, build: () => ({ ...base.build(), migrate: [] }) }),
  ).toContain('build().migrate must be a non-empty array of strings');
});
