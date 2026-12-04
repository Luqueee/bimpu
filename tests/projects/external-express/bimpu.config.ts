import { fileURLToPath } from 'node:url';
import { defineTestConfig } from 'bimpu';

const root = fileURLToPath(new URL('.', import.meta.url));
const repo = fileURLToPath(new URL('./repo/', import.meta.url));

export default defineTestConfig({
  projects: {
    externalExpress: {
      include: ['external-express.test.ts'],
      services: {
        mantis: {
          source: {
            kind: 'express',
            root: repo,
            entry: 'index.js',
            operation: { id: 'mint', path: '/mint' },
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
