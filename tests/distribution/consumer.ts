import { http } from '@bimpu/http';
import { defineProject } from 'bimpu';
import type { StandardSchemaV1 } from '@standard-schema/spec';

type Equal<TActual, TExpected> = 0 extends 1 & TActual
  ? false
  : [TActual] extends [TExpected]
    ? [TExpected] extends [TActual]
      ? true
      : false
    : false;
type Assert<TValue extends true> = TValue;

const params: StandardSchemaV1<{ id: string }> = {
  '~standard': { version: 1, vendor: 'consumer', validate: () => ({ value: { id: '1' } }) },
};
const response: StandardSchemaV1<unknown, { name: string }> = {
  '~standard': { version: 1, vendor: 'consumer', validate: () => ({ value: { name: 'Ada' } }) },
};
const client = http.client({
  baseUrl: 'http://example.test/',
  contract: http.define({ user: { method: 'GET', path: '/:id', params, response } }),
});
const result = client.call('user', { id: '1' });
export type ResultIsExact = Assert<Equal<typeof result, Promise<{ name: string }>>>;
// @ts-expect-error input must match the declared schema
void client.call('user', { id: 1 });
// @ts-expect-error unknown operations are not callable
void client.call('missing', { id: '1' });
// @ts-expect-error required parameters cannot be omitted
void client.call('user');
const project = defineProject({ api: { kind: 'http' } });
export type KindIsLiteral = Assert<Equal<typeof project.services.api.kind, 'http'>>;
// @ts-expect-error project services are readonly
project.services = { api: { kind: 'http' } };
