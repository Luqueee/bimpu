import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const workspace = fileURLToPath(new URL('../../../', import.meta.url));
const fixture = fileURLToPath(new URL('./services/', import.meta.url));
const cli = join(workspace, 'packages/bimpu/dist/cli/bin.js');

function build(cwd: string, binary: string, target: string): void {
  execFileSync('go', ['build', '-mod=readonly', '-o', binary, target], {
    cwd,
    stdio: 'inherit',
    timeout: 45_000,
  });
}

it('runs the checkout pilot cold and warm against persisted invoices', () => {
  const root = mkdtempSync(join(workspace, '.checkout-pilot-'));
  try {
    cpSync(join(fixture, 'billing'), join(root, 'billing'), { recursive: true });
    for (const name of [
      'app.mjs',
      'order.mjs',
      'invoice.mjs',
      'server.mjs',
      'checkout.test.ts',
      'bimpu.config.ts',
    ])
      copyFileSync(join(fixture, `${name}.txt`), join(root, name));
    const analyzer = process.env.BIMPU_PILOT_ANALYZER ?? join(root, 'analyzer');
    const billing = join(root, 'billing-server');
    build(join(root, 'billing'), billing, '.');
    if (!process.env.BIMPU_PILOT_ANALYZER)
      build(
        join(workspace, 'packages/discovery-go/analyzer'),
        analyzer,
        './cmd/bimpu-go-discovery',
      );
    const wrapper = join(root, 'analyzer-wrapper');
    const count = join(root, 'analyzer-count');
    writeFileSync(wrapper, `#!/bin/sh\nprintf x >> '${count}'\nexec '${analyzer}' "$@"\n`);
    chmodSync(wrapper, 0o755);
    const goBin = join(execFileSync('go', ['env', 'GOROOT'], { encoding: 'utf8' }).trim(), 'bin');
    const run = () =>
      spawnSync(process.execPath, [cli, 'test', 'checkout'], {
        cwd: root,
        encoding: 'utf8',
        timeout: 30_000,
        env: {
          ...process.env,
          PATH: `${goBin}:${process.env.PATH ?? ''}`,
          BIMPU_ANALYZER: wrapper,
          BILLING_BINARY: billing,
          CI: 'true',
          NO_COLOR: '1',
        },
      });
    const cold = run();
    expect(cold.status, cold.stdout + cold.stderr).toBe(0);
    expect(readFileSync(count, 'utf8')).toBe('x');
    const directory = join(root, '.bimpu', 'checkout');
    execFileSync(
      process.execPath,
      [
        join(workspace, 'node_modules/typescript/bin/tsc'),
        '--ignoreConfig',
        '--noEmit',
        '--strict',
        '--skipLibCheck',
        '--module',
        'esnext',
        '--moduleResolution',
        'bundler',
        '--target',
        'esnext',
        '--types',
        'node',
        join(directory, 'clients.d.ts'),
        join(root, 'checkout.test.ts'),
      ],
      { cwd: root, stdio: 'inherit', timeout: 10_000 },
    );
    const outputs = [
      join(directory, 'clients.json'),
      join(directory, 'clients.d.ts'),
      ...['orders', 'billing'].map((name) =>
        join(directory, `source-${createHash('sha256').update(name).digest('hex')}.json`),
      ),
    ];
    const timestamps = outputs.map((path) => statSync(path).mtimeMs);
    const warm = run();
    expect(warm.status, warm.stdout + warm.stderr).toBe(0);
    expect(readFileSync(count, 'utf8')).toBe('x');
    expect(outputs.map((path) => statSync(path).mtimeMs)).toEqual(timestamps);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 120_000);
