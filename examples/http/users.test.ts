import { expect } from 'vitest';
import { testFor } from 'luqu/vitest';
import lq from './luqu.config';

// Bind Vitest to the project; the callbacks get what `use` asks for.
const test = testFor(lq);

test('returns a user that exists', { use: ['client'] }, async ({ client }) => {
  expect(await client.call('getUser', { id: 'ada' })).toEqual({ id: 'ada', name: 'Ada Lovelace' });
});

test('exposes a declared failure as data', { use: ['client'] }, async ({ client }) => {
  const result = await client.result('getUser', { id: 'nobody' });
  expect(result.ok).toBe(false);
  expect(result.status).toBe(404);
});
