import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const workspace = fileURLToPath(new URL('../../../', import.meta.url));
const cli = `${workspace}packages/luqu/dist/cli/bin.js`;

// `containers` needs Docker, so it is run by hand; the others must keep working as documented.
it.each(['object', 'http'])(
  'the %s example passes with `luqu test`',
  (name) => {
    const run = spawnSync(process.execPath, [cli, 'test'], {
      cwd: `${workspace}examples/${name}`,
      encoding: 'utf8',
      env: { ...process.env, FORCE_COLOR: '0' },
    });
    expect(run.stdout + run.stderr).toContain('2 passed');
    expect(run.status).toBe(0);
  },
  60_000,
);
