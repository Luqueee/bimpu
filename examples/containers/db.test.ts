import { expect } from 'vitest';
import { testFor } from 'luqu/vitest';
import lq from './luqu.config';

// Bind Vitest to the project; the callbacks get what `use` asks for.
const test = testFor(lq);

test('the database is a real Postgres', { use: ['db'] }, ({ db }) => {
  expect(db.url).toMatch(/^postgres:\/\//);
});

test('the service reads the same database', { use: ['api', 'db'] }, async ({ api, db }) => {
  expect(await (await fetch(api.url)).text()).toBe(db.url);
});
