import { expectTypeOf } from 'vitest';
import { http } from '@bimpu/http';
import type { StandardSchemaV1 } from '@standard-schema/spec';

const params: StandardSchemaV1<{ readonly id: string }, { readonly id: string }> = {
  '~standard': {
    version: 1,
    vendor: 'type-test',
    validate(value) {
      if (
        typeof value === 'object' &&
        value !== null &&
        'id' in value &&
        typeof value.id === 'string'
      ) {
        return { value: { id: value.id } };
      }
      return { issues: [{ message: 'Expected id' }] };
    },
  },
};
const response: StandardSchemaV1<unknown, { readonly name: string }> = {
  '~standard': {
    version: 1,
    vendor: 'type-test',
    validate(value) {
      return typeof value === 'object' &&
        value !== null &&
        'name' in value &&
        typeof value.name === 'string'
        ? { value: { name: value.name } }
        : { issues: [{ message: 'Expected name' }] };
    },
  },
};
const client = http.client({
  baseUrl: 'http://localhost:8080',
  contract: http.define({ getUser: { method: 'GET', path: '/users/:id', params, response } }),
});
const user = client.call('getUser', { id: 'u1' });
expectTypeOf(user).toEqualTypeOf<Promise<{ readonly name: string }>>();
// @ts-expect-error -- declared path parameter accepts only a string
void client.call('getUser', { id: 1 });
