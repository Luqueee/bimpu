import { describe, expect, it } from 'vitest';
import { docker } from '../../../src/engines/docker';

describe('docker', () => {
  it('forwards the binary of the cli transport', async () => {
    const runtime = docker({ binary: '/nonexistent/luqu-docker' });
    await expect(runtime.listByLabel({ key: 'luqu', value: 'x' })).rejects.toThrow(/luqu-docker/);
  });

  it('rejects a transport it does not implement instead of falling back', () => {
    expect(() => {
      Reflect.apply(docker, undefined, [{ via: 'testcontainers' }]);
    }).toThrow('Unsupported docker transport: testcontainers');
  });
});
