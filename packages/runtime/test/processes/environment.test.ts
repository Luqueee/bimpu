import { describe, expect, it } from 'vitest';
import { withEnvironment } from '../../src/processes';
import type { ServiceProcess } from '../../src/processes';

const server = `
const http = require('node:http');
const server = http.createServer((req, res) => {
  res.end(JSON.stringify({ pid: process.pid, dependency: process.env.DEPENDENCY }));
});
server.listen(0, '127.0.0.1', () => console.log('LUQU_READY http://127.0.0.1:' + server.address().port));
`;

function service(script = server): ServiceProcess {
  return {
    cwd: process.cwd(),
    command: [process.execPath, '-e', script],
    ready: { path: '/health', timeoutMs: 2000 },
  };
}

async function readBody(url: string | undefined): Promise<{ pid: number; dependency: unknown }> {
  if (!url) throw new Error('Missing service URL');
  const body: unknown = await (await fetch(url)).json();
  if (typeof body !== 'object' || body === null || !('pid' in body) || typeof body.pid !== 'number')
    throw new Error('Invalid service response');
  return { pid: body.pid, dependency: 'dependency' in body ? body.dependency : undefined };
}

describe('process environments', () => {
  it('starts dependencies first and cleans up after use', async () => {
    let pid = 0;
    await withEnvironment(
      {
        dependent: { ...service(), env: { DEPENDENCY: { service: 'base' } } },
        base: service(),
      },
      async (urls) => {
        const body = await readBody(urls.dependent);
        pid = body.pid;
        expect(body.dependency).toBe(urls.base);
      },
    );
    expect(() => process.kill(pid, 0)).toThrow();
  });

  it('rejects missing and cyclic dependencies before spawning', async () => {
    const missing = { ...service(), env: { URL: { service: 'missing' } } };
    await expect(withEnvironment({ a: missing }, async () => {})).rejects.toThrow('missing');
    const a = { ...service(), env: { URL: { service: 'b' } } };
    const b = { ...service(), env: { URL: { service: 'a' } } };
    await expect(withEnvironment({ a, b }, async () => {})).rejects.toThrow('a -> b -> a');
  });

  it('rejects invalid markers and bounded readiness failures', async () => {
    const invalid = service(
      "console.log('LUQU_READY http://localhost:3000'); setInterval(() => {}, 1000)",
    );
    await expect(withEnvironment({ invalid }, async () => {})).rejects.toThrow(
      'Invalid LUQU_READY',
    );
    const hanging = {
      ...service('setInterval(() => {}, 1000)'),
      ready: { path: '/', timeoutMs: 100 },
    };
    await expect(withEnvironment({ hanging }, async () => {})).rejects.toThrow();
  });

  it('cancels a running use and releases the process', async () => {
    const controller = new AbortController();
    let pid = 0;
    const outcome = withEnvironment(
      { api: service() },
      async (urls) => {
        const body = await readBody(urls.api);
        pid = body.pid;
        controller.abort(new Error('cancelled'));
        return new Promise<never>(() => {});
      },
      controller.signal,
    );
    await expect(outcome).rejects.toThrow('cancelled');
    expect(() => process.kill(pid, 0)).toThrow();
  });

  it('fails active use when a service exits unexpectedly', async () => {
    const outcome = withEnvironment({ api: service() }, async (urls) => {
      const body = await readBody(urls.api);
      process.kill(body.pid, 'SIGTERM');
      return new Promise<never>(() => {});
    });
    await expect(outcome).rejects.toThrow('Service exited');
  });
});
