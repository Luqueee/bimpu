import { fileURLToPath } from 'node:url';
import { defineTestConfig } from 'bimpu';

const root = fileURLToPath(new URL('.', import.meta.url));
const server = fileURLToPath(new URL('./repo/form-data/', import.meta.url));

export default defineTestConfig({
  projects: {
    externalFiber: {
      include: ['external-fiber.test.ts'],
      services: {
        forms: {
          source: {
            kind: 'fiber',
            root: server,
            analyzer: '/work/bin/bimpu-go-discovery',
            operations: [{ id: 'bindStruct', path: '/struct' }],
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
