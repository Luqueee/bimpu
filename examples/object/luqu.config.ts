import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { external, luqu, ref, service } from 'luqu';

export default luqu
  // A database that already exists: borrowed, so Luqu never starts or stops it.
  .bind('db', external({ url: 'postgres://localhost:5432/app' }))
  // A service that receives the database URL through its environment.
  .bind('api', ({ db }) =>
    service({
      command: [process.execPath, 'server.ts'],
      env: { DATABASE_URL: ref(db, 'url') },
      ready: { path: '/health', timeoutMs: 5000 },
    }),
  )
  // A value of the `test` scope: every test gets its own directory and it is removed afterwards.
  .bind('scratch', () => mkdtempDisposable(), { scope: 'test' });

async function mkdtempDisposable() {
  const dir = await mkdtemp(join(tmpdir(), 'luqu-example-'));
  return { dir, [Symbol.asyncDispose]: () => rm(dir, { recursive: true, force: true }) };
}
