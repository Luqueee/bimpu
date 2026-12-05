import { docker } from '@luqu/containers';
import { postgres } from '@luqu/postgres';
import { luqu, ref, service } from 'luqu';

export default luqu
  // How containers are run: `via: 'cli'` (default) uses the `docker` command, `'api'` uses dockerode.
  .use(docker())
  // A real Postgres, owned by the session: started before the tests, removed after them.
  .bind('db', postgres({ image: 'postgres:17' }))
  .bind('api', ({ db }) =>
    service({
      command: [process.execPath, 'server.ts'],
      env: { DATABASE_URL: ref(db, 'url') },
      ready: { path: '/health', timeoutMs: 5000 },
    }),
  );
