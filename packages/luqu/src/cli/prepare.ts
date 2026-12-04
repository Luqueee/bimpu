import { mkdir, realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import type { PortableHttpContract } from '@luqu/contracts';
import { generateProjectClients } from '@luqu/codegen';
import type { SourceContext } from '@luqu/discovery';
import { sourceKey, readCached, readOwned, writeCached, writeChanged } from './cache';
import { isOpenApiStale, openApiDocument, writeOpenApi } from './openapi';
import type { OpenApiDocument } from './openapi';
import { getAdapter } from './load';
import type { AdapterRegistry } from './load';
import type { DecodedProject } from './config-schema';

async function ownedDirectory(parent: string, name: string): Promise<string> {
  const directory = resolve(parent, name);
  await mkdir(directory, { recursive: true });
  if ((await realpath(directory)) !== directory)
    throw new Error('Generated client directory cannot be a symbolic link');
  return directory;
}

async function prepareService(
  context: SourceContext,
  directory: string,
  service: string,
  config: {
    readonly source: DecodedProject['services'][string]['source'];
    readonly registry: AdapterRegistry;
    readonly write: boolean;
  },
): Promise<PortableHttpContract> {
  const { source, registry, write } = config;
  const adapter = getAdapter(registry, source.kind);
  const cache = resolve(
    directory,
    `source-${createHash('sha256').update(service).digest('hex')}.json`,
  );
  const key = await sourceKey(adapter, source, context);
  const cached = key ? await readCached(cache, key) : undefined;
  if (cached) return cached;
  const { contract } = await adapter.discover(source, context);
  if (!contract.operations.length) throw new Error('Service has no selected operations');
  if (write && key && key === (await sourceKey(adapter, source, context)))
    await writeCached(cache, key, contract);
  return contract;
}

interface PrepareOptions {
  readonly cwd: string;
  readonly name: string;
  readonly project: DecodedProject;
  readonly registry: AdapterRegistry;
  readonly signal: AbortSignal;
}

interface Compiled {
  readonly manifest: string;
  readonly declarations: string;
  readonly documents: readonly OpenApiDocument[];
}

/** Discovers every service and renders the generated files; touches the cache only when `write`. */
async function compile(
  { cwd, name, project, registry, signal }: PrepareOptions,
  directory: string,
  write: boolean,
): Promise<Compiled> {
  const contracts = new Map<string, PortableHttpContract>();
  for (const [service, config] of Object.entries(project.services)) {
    try {
      contracts.set(
        service,
        await prepareService({ cwd, signal }, directory, service, {
          source: config.source,
          registry,
          write,
        }),
      );
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      throw new Error(`Cannot generate ${name}/${service}: ${message}`, { cause });
    }
  }
  const documents: OpenApiDocument[] = [];
  for (const [service, config] of Object.entries(project.services)) {
    const contract = contracts.get(service);
    if (config.openapi !== undefined && contract)
      documents.push(openApiDocument(config.openapi, `${name}/${service}`, contract));
  }
  const artifacts = await generateProjectClients(name, Object.fromEntries(contracts));
  return { manifest: artifacts.manifest, declarations: artifacts.declarations, documents };
}

export interface Prepared {
  readonly manifest: string;
  /** Project-relative paths of every file generated, in POSIX form. */
  readonly files: readonly string[];
}

export async function prepare(options: PrepareOptions): Promise<Prepared> {
  const { cwd, name } = options;
  const directory = await ownedDirectory(await ownedDirectory(cwd, '.luqu'), name);
  const compiled = await compile(options, directory, true);
  for (const document of compiled.documents) await writeOpenApi(cwd, document);
  await writeChanged(resolve(directory, 'clients.json'), compiled.manifest);
  await writeChanged(resolve(directory, 'clients.d.ts'), compiled.declarations);
  return {
    manifest: compiled.manifest,
    files: [
      `.luqu/${name}/clients.json`,
      `.luqu/${name}/clients.d.ts`,
      ...compiled.documents.map(({ output }) => output),
    ],
  };
}

/** Lists generated files that are missing or differ from a fresh generation; never writes. */
export async function staleFiles(options: PrepareOptions): Promise<readonly string[]> {
  const { cwd, name } = options;
  const directory = resolve(cwd, '.luqu', name);
  const compiled = await compile(options, directory, false);
  const stale: string[] = [];
  for (const [file, content] of [
    ['clients.json', compiled.manifest],
    ['clients.d.ts', compiled.declarations],
  ] as const) {
    if ((await readOwned(resolve(directory, file))) !== content)
      stale.push(`.luqu/${name}/${file}`);
  }
  for (const document of compiled.documents)
    if (await isOpenApiStale(cwd, document)) stale.push(document.output);
  return stale;
}
