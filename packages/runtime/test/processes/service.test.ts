import { describe, expect, it } from 'vitest';
import { withSession } from '../../src/execution';
import { external } from '../../src/providers';
import { service } from '../../src/processes';
import { handle, ref } from '../../src/resources';

const server = `
const http = require('node:http');
const server = http.createServer((req, res) => res.end(process.env.DATABASE_URL));
server.listen(0, '127.0.0.1', () => console.log('LUQU_READY http://127.0.0.1:' + server.address().port));
`;

describe('service', () => {
  it('starts after the resource it references and receives its output', async () => {
    const api = service({
      command: [process.execPath, '-e', server],
      env: { DATABASE_URL: ref(handle<{ url: string }>('db'), 'url') },
      ready: { path: '/health', timeoutMs: 2000 },
    });
    const body = await withSession(
      { api, db: external({ url: 'postgres://staging/app' }) },
      async (session) => {
        const url = session.outputs.api?.url;
        if (!url) throw new Error('Missing service URL');
        return (await fetch(url)).text();
      },
    );
    expect(body).toBe('postgres://staging/app');
  });
});
