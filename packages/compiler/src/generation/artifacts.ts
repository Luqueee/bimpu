import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { Schema } from 'effect';
import type { PortableHttpContract } from '@bimpu/contracts';
import { generateClient } from './generate';

const manifestName = 'bimpu-manifest.json';
const manifestSchema = Schema.Struct({
  version: Schema.Literal(1),
  generator: Schema.Literal('bimpu-compiler-1'),
  dependencies: Schema.Struct({
    ajv: Schema.Literal('8.17.1'),
    typescriptGenerator: Schema.Literal('15.0.4'),
  }),
  sources: Schema.Array(Schema.Struct({ id: Schema.String, sha256: Schema.String })),
  files: Schema.Record(Schema.String, Schema.String),
});
const decodeManifest = Schema.decodeUnknownSync(manifestSchema, { onExcessProperty: 'error' });

function digest(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}
function missing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}
function safeName(path: string): boolean {
  return (
    path === 'runtime.ts' ||
    /^schemas\/[a-f0-9]\/[a-f0-9]\.ts$/.test(path) ||
    /^operations\/[a-f0-9]\/[a-f0-9](?:\/[a-f0-9])*\/[A-Za-z_$][\w$]*\.ts$/.test(path)
  );
}
async function inspectPathPart(
  current: string,
  name: string,
  isParent: boolean,
  create: boolean,
): Promise<void> {
  try {
    const info = await lstat(current);
    if (info.isSymbolicLink() || (isParent ? !info.isDirectory() : !info.isFile()))
      throw new Error(`Unsafe generated path: ${name}`);
  } catch (error) {
    if (!missing(error)) throw error;
    if (create && isParent) await mkdir(current);
  }
}

async function safePath(root: string, name: string, create: boolean): Promise<string> {
  if (name !== manifestName && !safeName(name)) throw new Error(`Invalid generated path: ${name}`);
  const parts = name.split('/');
  let current = root;
  for (const [index, part] of parts.entries()) {
    current = join(current, part);
    await inspectPathPart(current, name, index < parts.length - 1, create);
  }
  return current;
}

async function readOptional(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (missing(error)) return undefined;
    throw error;
  }
}

async function prior(root: string): Promise<ReturnType<typeof decodeManifest> | undefined> {
  const text = await readOptional(await safePath(root, manifestName, false));
  if (text === undefined) return undefined;
  const data: unknown = JSON.parse(text);
  const manifest = decodeManifest(data);
  for (const [name, hash] of Object.entries(manifest.files)) {
    if (!safeName(name) || !/^[a-f0-9]{64}$/.test(hash))
      throw new Error(`Invalid manifest entry: ${name}`);
  }
  return manifest;
}

async function prepare(
  contract: PortableHttpContract,
): Promise<{ files: Readonly<Record<string, string>>; manifest: string }> {
  const { files } = await generateClient(contract);
  const hashes = Object.fromEntries(
    Object.entries(files)
      .toSorted(([a], [b]) => a.localeCompare(b))
      .map(([name, text]) => [name, digest(text)]),
  );
  const manifest =
    JSON.stringify(
      {
        version: 1,
        generator: 'bimpu-compiler-1',
        dependencies: { ajv: '8.17.1', typescriptGenerator: '15.0.4' },
        sources: contract.sources,
        files: hashes,
      },
      null,
      2,
    ) + '\n';
  return { files, manifest };
}

async function outputRoot(directory: string): Promise<string> {
  const absolute = resolve(directory);
  const canonical = await realpath(absolute);
  if (canonical !== absolute || !(await lstat(canonical)).isDirectory())
    throw new Error(`Output root must be a real directory without symlinks: ${directory}`);
  return canonical.endsWith(sep) ? canonical.slice(0, -1) : canonical;
}

export async function checkGenerated(
  contract: PortableHttpContract,
  directory: string,
): Promise<readonly string[]> {
  const root = await outputRoot(directory);
  const expected = await prepare(contract);
  const old = await prior(root);
  const drift = new Set<string>();
  const actualManifest = await readOptional(await safePath(root, manifestName, false));
  if (actualManifest !== expected.manifest) drift.add(manifestName);
  const names = new Set([...Object.keys(expected.files), ...Object.keys(old?.files ?? {})]);
  for (const name of names) {
    const actual = await readOptional(await safePath(root, name, false));
    if (actual !== expected.files[name]) drift.add(name);
  }
  return [...drift].toSorted();
}
async function removeTemporary(path: string): Promise<void> {
  try {
    await unlink(path);
  } catch (error) {
    if (!missing(error)) throw error;
  }
}

async function atomicWrite(path: string, content: string): Promise<void> {
  const temporary = join(dirname(path), `.bimpu-${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, content, { flag: 'wx' });
    await rename(temporary, path);
  } finally {
    await removeTemporary(temporary);
  }
}

async function ensureOwned(
  root: string,
  names: ReadonlySet<string>,
  old: { readonly files: Readonly<Record<string, string>> } | undefined,
): Promise<void> {
  for (const name of names) {
    const actual = await readOptional(await safePath(root, name, false));
    if (
      actual !== undefined &&
      (old?.files[name] === undefined || digest(actual) !== old.files[name])
    )
      throw new Error(`Refusing to overwrite unowned or modified file: ${name}`);
  }
}

export async function writeGenerated(
  contract: PortableHttpContract,
  directory: string,
): Promise<void> {
  const root = await outputRoot(directory);
  const expected = await prepare(contract);
  const old = await prior(root);
  const names = new Set([...Object.keys(expected.files), ...Object.keys(old?.files ?? {})]);
  await ensureOwned(root, names, old);
  for (const name of names) {
    const path = await safePath(root, name, true);
    const content = expected.files[name];
    if (content === undefined) {
      if ((await readOptional(path)) !== undefined) await unlink(path);
      continue;
    }
    await atomicWrite(path, content);
  }
  const path = await safePath(root, manifestName, false);
  await atomicWrite(path, expected.manifest);
}
