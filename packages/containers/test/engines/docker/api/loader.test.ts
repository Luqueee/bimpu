import { expect, it, vi } from 'vitest';
import { createApiRuntime } from '../../../../src/engines/docker/api';

it('reports the missing optional dependency only on first operation', async () => {
  vi.doMock('dockerode', () => {
    throw new Error('module unavailable');
  });
  const runtime = createApiRuntime();
  await expect(runtime.listByLabel({ key: 'a', value: 'b' })).rejects.toThrow(
    'Install "dockerode" to use docker({ via: \'api\' })',
  );
  vi.doUnmock('dockerode');
});
