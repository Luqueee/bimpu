import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../../..');
const packages = [
  'packages/core',
  'packages/contracts',
  'packages/adapters/http',
  'packages/bimpu',
];
function checkImportGraph(graph: string): void {
  const modules = new Set(readFileSync(graph, 'utf8').trim().split('\n'));
  for (const url of modules) {
    if (
      /\/node_modules\/(?:@bimpu\/(?:http|compiler|web)|(?:docker|playwright|puppeteer))(?:\/|$)/.test(
        url,
      )
    ) {
      throw new Error(`Optional dependency loaded by facade: ${url}`);
    }
  }
  console.log(`Cold import graph: ${modules.size} distinct resolved modules`);
}

const temp = mkdtempSync(join(tmpdir(), 'bimpu-distribution-'));
try {
  const archives = packages.map((path, index) => {
    const name = `package-${index}.tgz`;
    execFileSync('bun', ['pm', 'pack', '--filename', join(temp, name), '--ignore-scripts'], {
      cwd: resolve(root, path),
      stdio: 'inherit',
    });
    return join(temp, name);
  });
  const isolated = mkdtempSync(join(tmpdir(), 'bimpu-facade-'));
  try {
    writeFileSync(
      join(isolated, 'package.json'),
      JSON.stringify({ private: true, type: 'module' }),
    );
    execFileSync(
      'npm',
      [
        'install',
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        ...archives.filter((_, index) => index !== 2),
      ],
      { cwd: isolated, stdio: 'inherit' },
    );
    for (const name of ['cold-import', 'import-graph']) {
      execFileSync(
        'bun',
        [
          'build',
          resolve(root, 'tests/distribution', `${name}.ts`),
          '--target=node',
          '--format=esm',
          '--packages=external',
          `--outfile=${join(isolated, `${name}.mjs`)}`,
        ],
        { cwd: root, stdio: 'inherit' },
      );
    }
    execFileSync('node', ['cold-import.mjs'], { cwd: isolated, stdio: 'inherit' });
    const graph = join(isolated, 'import-graph.txt');
    execFileSync('node', ['--experimental-loader', './import-graph.mjs', 'cold-import.mjs'], {
      cwd: isolated,
      env: { ...process.env, BIMPU_IMPORT_GRAPH: graph },
      stdio: 'inherit',
    });
    checkImportGraph(graph);
  } finally {
    rmSync(isolated, { recursive: true, force: true });
  }
  writeFileSync(join(temp, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
  execFileSync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', ...archives], {
    cwd: temp,
    stdio: 'inherit',
  });
  for (const name of ['consumer.mjs', 'consumer.ts', 'tsconfig.json']) {
    copyFileSync(resolve(root, 'tests/distribution', name), join(temp, name));
  }
  execFileSync('node', ['consumer.mjs'], { cwd: temp, stdio: 'inherit' });
  execFileSync(resolve(root, 'node_modules/.bin/tsc'), ['--project', join(temp, 'tsconfig.json')], {
    cwd: temp,
    stdio: 'inherit',
  });
} finally {
  rmSync(temp, { recursive: true, force: true });
}
