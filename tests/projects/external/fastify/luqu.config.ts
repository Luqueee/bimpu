import { fileURLToPath } from 'node:url';
import { defineTestConfig } from 'luqu';

const root = fileURLToPath(new URL('.', import.meta.url));
const repo = fileURLToPath(new URL('./repo/', import.meta.url));

export default defineTestConfig({
  projects: {
    externalFastify: {
      include: ['external-fastify.test.ts'],
      services: {
        benchmark: {
          source: {
            kind: 'fastify',
            root: repo,
            entry: 'benchmarks/fastify.cjs',
            operations: [{ id: 'hello', method: 'GET', path: '/' }],
          },
          process: {
            cwd: root,
            command: [process.execPath, 'launcher.ts'],
            ready: { path: '/', timeoutMs: 5000 },
          },
        },
      },
    },
  },
});
