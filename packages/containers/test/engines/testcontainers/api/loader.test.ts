import { expect, it, vi } from 'vitest';
import { testcontainers } from '../../../../src/engines/testcontainers/testcontainers';

it('reports the missing optional dependency only on first operation', async () => {
  vi.doMock('testcontainers', () => {
    throw new Error('module unavailable');
  });
  const runtime = testcontainers();
  await expect(runtime.listByLabel({ key: 'a', value: 'b' })).rejects.toThrow(
    'Install "testcontainers" to use testcontainers()',
  );
  vi.doUnmock('testcontainers');
});
