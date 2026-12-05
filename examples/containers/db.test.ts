import { expect } from 'vitest';
import { test } from './test';

test('the database is a real Postgres', { use: ['db'] }, ({ db }) => {
  expect(db.url).toMatch(/^postgres:\/\//);
});

test('the service reads the same database', { use: ['api', 'db'] }, async ({ api, db }) => {
  expect(await (await fetch(api.url)).text()).toBe(db.url);
});
