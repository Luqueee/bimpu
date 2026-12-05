import { expect, it, vi } from 'vitest';
import { loadPostgres } from '../../../src/introspectors/postgres/loader';

it('reports a missing optional driver', async () => {
  vi.doMock('pg', () => {
    throw new Error('module unavailable');
  });
  await expect(loadPostgres()).rejects.toThrow('Install "pg" to use postgres schema introspection');
  vi.doUnmock('pg');
});
