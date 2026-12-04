import { mkdir, realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import type { PortableHttpContract } from '@luqu/contracts';
import { generateProjectClients } from '@luqu/codegen';
import type { SourceContext } from '@luqu/discovery';
import { sourceKey, readCached, writeCached, writeChanged } from './cache';
import { writeOpenApi } from './openapi';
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
  },
): Promise<PortableHttpContract> {
  const { source, registry } = config;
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
  if (key && key === (await sourceKey(adapter, source, context)))
    await writeCached(cache, key, contract);
  return contract;
}

export async function prepare({
  cwd,
  name,
  project,
  registry,
  signal,
}: {
  readonly cwd: string;
  readonly name: string;
  readonly project: DecodedProject;
  readonly registry: AdapterRegistry;
  readonly signal: AbortSignal;
}): Promise<string> {
  const directory = await ownedDirectory(await ownedDirectory(cwd, '.luqu'), name);
  const contracts = new Map<string, PortableHttpContract>();
  for (const [service, config] of Object.entries(project.services)) {
    try {
      contracts.set(
        service,
        await prepareService({ cwd, signal }, directory, service, {
          source: config.source,
          registry,
        }),
      );
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      throw new Error(`Cannot generate ${name}/${service}: ${message}`, { cause });
    }
  }
  for (const [service, config] of Object.entries(project.services)) {
    const contract = contracts.get(service);
    if (config.openapi !== undefined && contract)
      await writeOpenApi(cwd, config.openapi, `${name}/${service}`, contract);
  }
  const artifacts = await generateProjectClients(name, Object.fromEntries(contracts));
  await writeChanged(resolve(directory, 'clients.json'), artifacts.manifest);
  await writeChanged(resolve(directory, 'clients.d.ts'), artifacts.declarations);
  return artifacts.manifest;
}
