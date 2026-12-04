import { fileURLToPath } from 'node:url';
import { defineTestConfig } from 'luqu';

const root = fileURLToPath(new URL('.', import.meta.url));
const server = fileURLToPath(new URL('./repo/basic/', import.meta.url));

export default defineTestConfig({
  projects: {
    externalGin: {
      include: ['external-gin.test.ts'],
      services: {
        basic: {
          source: {
            kind: 'gin',
            root: server,
            analyzer: '/work/bin/luqu-go-discovery',
            operations: [
              { id: 'getUser', method: 'GET', path: '/user/:name' },
              { id: 'admin', method: 'POST', path: '/admin' },
            ],
          },
          process: {
            cwd: root,
            command: [process.execPath, 'launcher.ts'],
            ready: { path: '/health', timeoutMs: 5000 },
          },
        },
      },
    },
  },
});
