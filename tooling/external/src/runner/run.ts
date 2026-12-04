import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseCase } from './case';
import { createContainer, docker, execute } from './docker';
import type { ExternalCase } from './case';
import { dirty, revision, stage } from './stage';
import { stageGo } from './go';

const root = resolve(import.meta.dirname, '../../../..');
const cases: Readonly<Record<string, string>> = {
  externalExpress: 'tests/projects/external-express',
  externalFiber: 'tests/projects/external-fiber',
  externalFastify: 'tests/projects/external-fastify',
};
const git = [
  'git',
  '-c',
  'protocol.allow=never',
  '-c',
  'protocol.https.allow=always',
  '-c',
  'http.followRedirects=false',
  '-c',
  'core.hooksPath=/dev/null',
];

function artifact(container: string, id: string, file: string): Buffer {
  const script = `const fs=require('fs');const p=process.argv[1].split('/');let s='';for(const x of p){if(!x)continue;s+='/'+x;const st=fs.lstatSync(s);if(st.isSymbolicLink())throw Error('symlink');}const st=fs.lstatSync(s);if(!st.isFile()||st.size>8388608)throw Error('invalid artifact');process.stdout.write(fs.readFileSync(s).toString('base64'));`;
  return Buffer.from(
    execute(container, '/work/case', ['bun', '-e', script, `/work/case/.luqu/${id}/${file}`]),
    'base64',
  );
}

function cleanup(container: string, temporary: string): boolean {
  let success = true;
  if (container) {
    try {
      docker(['rm', '-f', container], 15_000);
    } catch {
      success = false;
    }
  }
  if (temporary) rmSync(temporary, { recursive: true, force: true });
  return success;
}

interface Context {
  container: string;
  id: string;
  resultDirectory: string;
  result: Record<string, unknown>;
  phase: (name: string) => void;
  save: () => void;
}

function prepareSource(context: Context, spec: ExternalCase): void {
  const { container, phase, result } = context;
  phase('dependencies');
  execute(container, '/work', ['bun', 'install', '--frozen-lockfile', '--ignore-scripts'], 300_000);
  phase('clone');
  execute(container, '/work/case', [...git, 'init', '--template=/dev/null', 'repo']);
  execute(container, '/work/case/repo', [...git, 'remote', 'add', 'origin', spec.repository]);
  execute(
    container,
    '/work/case/repo',
    [...git, 'fetch', '--depth=1', 'origin', spec.commit],
    300_000,
  );
  execute(container, '/work/case/repo', [...git, 'checkout', '--detach', 'FETCH_HEAD']);
  const resolved = execute(container, '/work/case/repo', [...git, 'rev-parse', 'HEAD']).trim();
  if (resolved !== spec.commit) throw new Error('Fetched commit mismatch');
  result.resolvedCommit = resolved;
  if (spec.toolchain === 'go1.26.0') {
    phase('go-dependencies');
    const module = join('/work/case/repo', spec.goModule ?? '.');
    execute(container, module, [...git, 'ls-files', '--error-unmatch', '--', 'go.mod', 'go.sum']);
    execute(
      container,
      module,
      [
        'env',
        'GOPROXY=https://proxy.golang.org',
        'GONOPROXY=none',
        'GONOSUMDB=none',
        'go',
        'mod',
        'download',
      ],
      300_000,
    );
    execute(container, module, [...git, 'diff', '--exit-code', '--', 'go.mod', 'go.sum']);
  }
  phase('isolation');
  docker(['network', 'disconnect', 'bridge', container]);
  if (spec.toolchain === 'go1.26.0') {
    phase('go-helper');
    execute(
      container,
      '/work/analyzer',
      ['go', 'build', '-o', '/work/bin/luqu-go-discovery', './cmd/luqu-go-discovery'],
      300_000,
    );
  }
}

function generate(context: Context): void {
  const { container, id, result, phase } = context;
  phase('generate');
  const start = performance.now();
  try {
    execute(
      container,
      '/work/case',
      ['bun', '/work/packages/luqu/dist/cli/bin.js', 'generate', id],
      300_000,
    );
  } finally {
    result.generationDurationMs = performance.now() - start;
  }
}

function testCase(context: Context, spec: ExternalCase): void {
  const { container, id, resultDirectory, result, phase, save } = context;
  generate(context);
  phase('artifacts');
  const hashes: Record<string, string> = {};
  for (const file of ['clients.json', 'clients.d.ts']) {
    const data = artifact(container, id, file);
    writeFileSync(join(resultDirectory, file), data);
    hashes[file] = createHash('sha256').update(data).digest('hex');
    result.artifacts = hashes;
    save();
  }
  phase('typecheck');
  execute(
    container,
    '/work/case',
    ['bun', '/work/node_modules/typescript/bin/tsc', '--project', 'tsconfig.json'],
    120_000,
  );
  if (spec.mode === 'e2e') {
    if (spec.toolchain === 'go1.26.0') {
      phase('go-service-build');
      execute(
        container,
        join('/work/case/repo', spec.goModule ?? '.'),
        ['go', 'build', '-mod=readonly', '-o', '/work/bin/external-service', '.'],
        300_000,
      );
    }
    phase('test');
    execute(
      container,
      '/work/case',
      ['bun', '/work/packages/luqu/dist/cli/bin.js', 'test', id],
      300_000,
    );
  }
}

function createReport(id: string) {
  const resultDirectory = join(
    root,
    'build',
    'external-results',
    id,
    `${Date.now()}-${randomUUID()}`,
  );
  mkdirSync(resultDirectory, { recursive: true });
  const toolchain = {
    bun: '1.3.14',
    bunImage: 'oven/bun:1.3.14',
    node: '24.21.0',
    image: 'node:24.21.0-bookworm',
    docker: 'unix socket',
    ...(id === 'externalFiber' ? { go: '1.26.0', goImage: 'golang:1.26.0-bookworm' } : {}),
  };
  const result: Record<string, unknown> = {
    case: id,
    status: 'failed',
    phase: 'case',
    luquRevision: revision(root),
    luquDirty: dirty(root),
    toolchain,
    artifacts: {},
  };
  const save = (): void =>
    writeFileSync(join(resultDirectory, 'result.json'), `${JSON.stringify(result, null, 2)}\n`);
  const phase = (name: string): void => {
    result.phase = name;
    save();
  };
  return { resultDirectory, result, save, phase };
}

function prepareStage(directory: string, temporary: string, spec: ExternalCase): void {
  const destination = join(temporary, 'stage');
  stage(root, destination, directory);
  if (spec.toolchain === 'go1.26.0') {
    stageGo(root, destination);
    mkdirSync(join(destination, 'bin'), { recursive: true });
  }
}

export function run(id: string): void {
  const selected = cases[id];
  if (!Object.hasOwn(cases, id) || !selected) throw new Error('Unknown external case');
  const directory = join(root, selected);
  const { resultDirectory, result, save, phase } = createReport(id);
  let container = '';
  let temporary = '';
  let failure: unknown;
  save();
  try {
    const spec = parseCase(JSON.parse(readFileSync(join(directory, 'case.json'), 'utf8')));
    result.repository = spec.repository;
    result.commit = spec.commit;
    phase('staging');
    temporary = mkdtempSync(join(tmpdir(), 'luqu-external-'));
    prepareStage(directory, temporary, spec);
    phase('container');
    container = createContainer(temporary);
    docker(['cp', '-a', `${temporary}/stage`, `${container}:/work`]);
    docker(['cp', join(temporary, 'bun'), `${container}:/usr/local/bin/bun`]);
    docker(['start', container]);
    const context = { container, id, resultDirectory, result, phase, save };
    prepareSource(context, spec);
    testCase(context, spec);
    result.status = 'passed';
    phase('complete');
  } catch (error) {
    failure = error;
    result.error =
      error instanceof Error && error.message.startsWith('Docker command failed')
        ? error.message
        : 'Case or execution failed';
  } finally {
    if (!cleanup(container, temporary)) {
      result.status = 'failed';
      result.phase = 'cleanup';
      result.error = 'Container cleanup failed';
      failure ??= new Error('Container cleanup failed');
    }
    save();
  }
  if (failure)
    throw new Error(`External case failed in ${String(result.phase)}; result: ${resultDirectory}`, {
      cause: failure,
    });
  console.log(`External case passed; result: ${resultDirectory}`);
}
