import { fileURLToPath } from 'node:url';
import { docker, postgres } from '@luqu/containers';
import { luqu } from 'luqu';

const lq = luqu
  .use(docker())
  // `migrate` is your migration command: `luqu introspect db` runs it on the fresh database
  // (with DATABASE_URL) before it reads the catalog.
  .bind(
    'db',
    postgres({
      migrate: [process.execPath, fileURLToPath(new URL('./migrate.ts', import.meta.url))],
    }),
  );

export default lq;
