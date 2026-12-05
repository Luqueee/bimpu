import { http } from '@luqu/http';
import { luqu, service } from 'luqu';
import { contract } from './contract';

export default luqu
  .bind('api', () =>
    service({
      command: [process.execPath, 'server.ts'],
      ready: { path: '/health', timeoutMs: 5000 },
    }),
  )
  // The client is built from the address the service got; it is cheap, so one per test.
  .bind('client', ({ api }) => http.client({ baseUrl: api.url, contract }), {
    scope: 'test',
    needs: ['api'],
  });
