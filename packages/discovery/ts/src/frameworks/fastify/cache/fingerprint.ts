import { createHash } from 'node:crypto';
import { lstat, readFile, readdir, realpath } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifySourceConfig } from '../model';

const digest = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');

async function childHash(path: string, name: string, source: boolean): Promise<string | undefined> {
  if (source && ['.git', '.luqu', 'node_modules'].includes(name)) return undefined;
  const child = join(path, name);
  const stat = await lstat(child);
  if (stat.isSymbolicLink()) throw new Error('Symbolic link in cache input');
  if (source && stat.isFile() && !/\.(?:[cm]?[jt]sx?|json)$/.test(name)) return undefined;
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
        /(?:^|[/\\])\.(?:luqu|git)(?:[/\\]|['"])/.test(text)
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

export async function fastifyFingerprint(
  input: FastifySourceConfig,
  cwd: string,
): Promise<string | undefined> {
  try {
    const root = resolve(cwd, input.root);
    if ((await realpath(root)) !== root) return undefined;
    const adapterPath = fileURLToPath(import.meta.resolve('@luqu/discovery-ts'));
    return digest(
      JSON.stringify({
        root,
        entry: input.entry,
        operations: input.operations,
        source: await tree(root, true),
        adapterCode: await tree(dirname(adapterPath)),
        typescript: await tree(createRequire(adapterPath).resolve('typescript')),
      }),
    );
  } catch {
    return undefined;
  }
}
