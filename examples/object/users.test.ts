import { existsSync } from 'node:fs';
import { expect } from 'vitest';
import { test } from './test';

test(
  'the service sees the database of the project',
  { use: ['api', 'db'] },
  async ({ api, db }) => {
    expect(await (await fetch(api.url)).text()).toBe(db.url);
  },
);

test('each test gets a fresh directory', { use: ['scratch'] }, ({ scratch }) => {
  expect(existsSync(scratch.dir)).toBe(true);
});
