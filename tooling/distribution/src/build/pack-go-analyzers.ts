import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { goAnalyzerDistribution } from '../workspaces';

const root = resolve(import.meta.dirname, '../../../..');
const output = process.argv[2];
if (!output) throw new Error('Usage: bun run pack:go-analyzers <output-directory>');
const directory = resolve(output);
mkdirSync(directory, { recursive: true });
const { version, targets } = goAnalyzerDistribution(root);
const temporary = mkdtempSync(join(tmpdir(), 'luqu-go-pack-'));
try {
  for (const { os, cpu, goarch } of targets) {
    const name = `discovery-go-${os}-${cpu}`;
    const packageDir = join(temporary, name);
    mkdirSync(join(packageDir, 'bin'), { recursive: true });
    const binary = join(packageDir, 'bin/luqu-go-discovery');
    execFileSync(
      'go',
      ['build', '-mod=readonly', '-trimpath', '-o', binary, './cmd/luqu-go-discovery'],
      {
        cwd: join(root, 'packages/discovery/go/analyzer'),
        env: {
          ...process.env,
          GOOS: os,
          GOARCH: goarch,
          CGO_ENABLED: '0',
          GOTOOLCHAIN: 'local',
          GOFLAGS: '',
          GOWORK: 'off',
        },
        stdio: 'inherit',
      },
    );
    chmodSync(binary, 0o755);
    writeFileSync(
      join(packageDir, 'package.json'),
      JSON.stringify(
        {
          name: `@luqu/${name}`,
          version,
          license: 'MIT',
          os: [os],
          cpu: [cpu],
          files: ['bin'],
          exports: { './bin/luqu-go-discovery': './bin/luqu-go-discovery' },
        },
        null,
        2,
      ),
    );
    execFileSync(
      'bun',
      ['pm', 'pack', '--filename', join(directory, `${name}-${version}.tgz`), '--ignore-scripts'],
      { cwd: packageDir, stdio: 'inherit' },
    );
  }
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
