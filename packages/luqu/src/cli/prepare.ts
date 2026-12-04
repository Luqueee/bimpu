import { mkdir, realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import type { PortableHttpContract } from '@luqu/contracts';
import { generateProjectClients } from '@luqu/codegen';
import { fiberSourceImporter, resolveFiberAnalyzer } from '@luqu/discovery-go';
import { expressSourceImporter } from '@luqu/discovery-typescript';
import { sourceKey, readCached, writeCached, writeChanged } from './cache';
import { writeOpenApi } from './openapi';
import type { ConfiguredProject, ServiceSource } from '../config';

async function discover(
  cwd: string,
  input: ServiceSource,
  analyzer?: string,
): Promise<PortableHttpContract> {
  const root = resolve(cwd, input.root);
  const result =
    input.kind === 'express'
      ? await expressSourceImporter.load({ root, entry: input.entry, operation: input.operation })
      : await fiberSourceImporter.load({
          root,
          ...(analyzer === undefined ? {} : { analyzer }),
          operations: input.operations,
        });
  if (!result.contract.operations.length) throw new Error('Service has no selected operations');
  return result.contract;
}

async function ownedDirectory(parent: string, name: string): Promise<string> {
  const directory = resolve(parent, name);
  await mkdir(directory, { recursive: true });
  if ((await realpath(directory)) !== directory)
    throw new Error('Generated client directory cannot be a symbolic link');
  return directory;
}

async function prepareService(
  cwd: string,
  directory: string,
  service: string,
  source: ServiceSource,
): Promise<PortableHttpContract> {
  const analyzer =
    source.kind === 'fiber'
      ? resolveFiberAnalyzer(source.analyzer ? resolve(cwd, source.analyzer) : undefined)
      : undefined;
  const cache = resolve(
    directory,
    `source-${createHash('sha256').update(service).digest('hex')}.json`,
  );
  const key = await sourceKey(cwd, source, analyzer);
  const cached = key ? await readCached(cache, key) : undefined;
  if (cached) return cached;
  const contract = await discover(cwd, source, analyzer);
  if (key && key === (await sourceKey(cwd, source, analyzer)))
    await writeCached(cache, key, contract);
  return contract;
}

export async function prepare(
  cwd: string,
  name: string,
  project: ConfiguredProject,
): Promise<string> {
  const directory = await ownedDirectory(await ownedDirectory(cwd, '.luqu'), name);
  const contracts = new Map<string, PortableHttpContract>();
  for (const [service, config] of Object.entries(project.services)) {
    try {
      contracts.set(service, await prepareService(cwd, directory, service, config.source));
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
