import { expect, it } from 'vitest';
import type { JsonValue, PortableHttpContract } from '@bimpu/contracts';
import { bundleSchemas } from '../../src/schemas';

function contract(schema: JsonValue): PortableHttpContract {
  return {
    version: 1,
    protocol: 'http',
    sources: [{ id: 'api', sha256: 'digest' }],
    schemas: [{ id: 'api#/Node', source: 'api', pointer: '/Node', schema }],
    operations: [],
  };
}

it('bundles a supported schema', () => {
  const bundle = bundleSchemas(contract({ type: 'string' }));
  expect(bundle.names.get('api#/Node')).toBe('schema0');
  expect(bundle.schema.$defs.schema0).toEqual({ type: 'string' });
});

it('rejects non-string and unknown references', () => {
  expect(() => bundleSchemas(contract({ $ref: 42 }))).toThrow('Schema reference must be a string');
  expect(() => bundleSchemas(contract({ $ref: 'missing' }))).toThrow(
    'Unknown schema reference: missing',
  );
});
