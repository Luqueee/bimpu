import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lstat, readFile, readdir, realpath } from 'node:fs/promises';
import type { FiberSourceConfig } from '../model';
import { resolveFiberAnalyzer } from '../resolve-analyzer';

const digest = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const missing = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT';

async function childHash(path: string, name: string, source: boolean): Promise<string | undefined> {
  if (source && ['.git', '.luqu', 'node_modules'].includes(name)) return undefined;
  const child = join(path, name);
  const stat = await lstat(child);
  if (stat.isSymbolicLink()) throw new Error('Symbolic link in cache input');
  if (
    source &&
    stat.isFile() &&
    !/\.(?:go|s|syso|h)$/.test(name) &&
    name !== 'go.mod' &&
    name !== 'go.sum'
  )
    return undefined;
  return `${JSON.stringify(name)}:${await tree(child, source)}`;
}

async function tree(path: string, source = false): Promise<string> {
  const stat = await lstat(path);
  if (stat.isSymbolicLink()) throw new Error('Symbolic link in cache input');
  if (stat.isFile()) {
    const data = await readFile(path);
    if (source) {
      const text = data.toString('utf8');
      if (
        /\\(?:x[0-9a-f]{2}|u[0-9a-f]{4})/i.test(text) ||
        ['//go:embed', 'node_modules', '.luqu', '.git'].some((value) => text.includes(value))
      )
        throw new Error('Unsupported source input');
    }
    return digest(data);
  }
  if (!stat.isDirectory()) throw new Error('Unsupported cache input');
  const hashes: string[] = [];
  for (const name of (await readdir(path)).toSorted()) {
    const hash = await childHash(path, name, source);
    if (hash !== undefined) hashes.push(hash);
  }
  return digest(hashes.join('\n'));
}

async function optionalTree(path: string): Promise<string> {
  try {
    return await tree(path);
  } catch (error) {
    if (missing(error)) return 'missing';
    throw error;
  }
}

async function goCandidate(directory: string): Promise<string | undefined> {
  try {
    const executable = await realpath(resolve(directory || '.', 'go'));
    const root = process.env.GOROOT || dirname(dirname(executable));
    if (dirname(executable) !== join(root, 'bin')) throw new Error('Unsupported Go launcher');
    if (!(await lstat(join(root, 'src'))).isDirectory()) throw new Error('Incomplete Go toolchain');
    // shortcut: installed Go toolchains are immutable; hash their contents if that convention changes.
    return digest(
      [
        await tree(executable),
        await tree(join(root, 'VERSION')),
        await optionalTree(join(root, 'go.env')),
      ].join(':'),
    );
  } catch (error) {
    if (missing(error)) return undefined;
    throw error;
  }
}

async function goIdentity(): Promise<string> {
  for (const directory of (process.env.PATH || '').split(delimiter)) {
    const candidate = await goCandidate(directory);
    if (candidate) return candidate;
  }
  throw new Error('Go executable not found');
}
let toolchain: Promise<string> | undefined;

function moduleNames(sum: string): string[] {
  const names = new Set<string>();
  for (const line of sum.split('\n')) {
    const [name, version] = line.split(' ');
    if (!name || !version || version.endsWith('/go.mod')) continue;
    if (!/^[\w./~+-]+$/.test(name) || !/^[\w.+-]+$/.test(version) || name.split('/').includes('..'))
      throw new Error('Unsupported Go module path');
    names.add(`${name}@${version}`.replace(/[A-Z]/g, (letter) => `!${letter.toLowerCase()}`));
  }
  return [...names].toSorted();
}

async function moduleState(moduleCache: string, name: string): Promise<string> {
  try {
    const path = join(moduleCache, name);
    if ((await realpath(path)) !== path) throw new Error('Symbolic link in Go module cache');
    return `${name}:present`;
  } catch (error) {
    if (missing(error)) return `${name}:missing`;
    throw error;
  }
}

async function modulePresence(root: string): Promise<string[]> {
  let sum: string;
  try {
    sum = await readFile(join(root, 'go.sum'), 'utf8');
  } catch (error) {
    if (missing(error)) return [];
    throw error;
  }
  const gopath = (process.env.GOPATH || join(homedir(), 'go')).split(delimiter)[0];
  if (!gopath) throw new Error('Unsupported GOPATH');
  const moduleCache = resolve(process.env.GOMODCACHE || join(gopath, 'pkg/mod'));
  const present: string[] = [];
  for (const name of moduleNames(sum)) present.push(await moduleState(moduleCache, name));
  return present;
}

async function goInputs(root: string, analyzer: string): Promise<unknown> {
  const mod = await readFile(join(root, 'go.mod'), 'utf8');
  if (/^\s*replace(?:\s|\()/m.test(mod)) throw new Error('Module replacements are not cacheable');
  const env = Object.fromEntries(
    Object.entries(process.env)
      .filter(
        ([name]) => name.startsWith('GO') || ['PATH', 'HOME', 'XDG_CONFIG_HOME'].includes(name),
      )
      .toSorted(([a], [b]) => a.localeCompare(b)),
  );
  const goenvPath =
    process.env.GOENV || join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'go/env');
  const goenv = process.env.GOENV === 'off' ? 'off' : await optionalTree(goenvPath);
  if (
    goenv !== 'off' &&
    goenv !== 'missing' &&
    /^(?:GOPATH|GOMODCACHE|GOROOT)=/m.test(await readFile(goenvPath, 'utf8'))
  )
    throw new Error('Unsupported Go environment configuration');
  // shortcut: the versioned Go module cache is immutable; hash modules if that convention changes.
  return {
    env,
    goenv,
    go: await (toolchain ??= goIdentity()),
    analyzer: await tree(analyzer),
    modules: await modulePresence(root),
  };
}

export async function fiberFingerprint(
  input: FiberSourceConfig,
  cwd: string,
): Promise<string | undefined> {
  try {
    const root = resolve(cwd, input.root);
    if ((await realpath(root)) !== root) return undefined;
    const analyzer = resolveFiberAnalyzer(
      input.analyzer ? resolve(cwd, input.analyzer) : undefined,
    );
    const adapterPath = fileURLToPath(import.meta.resolve('@luqu/discovery-go'));
    return digest(
      JSON.stringify({
        root,
        operations: input.operations.map(({ id, path, method }) => ({
          id,
          path,
          method: method ?? 'POST',
        })),
        source: await tree(root, true),
        adapterCode: await tree(dirname(adapterPath)),
        go: await goInputs(root, analyzer),
      }),
    );
  } catch {
    return undefined;
  }
}
