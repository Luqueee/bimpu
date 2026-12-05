import { resolve } from 'node:path';
import { loadConfigFromFile } from 'vite';
import type { PortableHttpContract } from '@luqu/contracts';
import type { SourceAdapter } from '@luqu/discovery';
import { fiberSourceAdapter, ginSourceAdapter } from '@luqu/discovery-go';
import { expressSourceAdapter, fastifySourceAdapter } from '@luqu/discovery-ts';
import type { Bindings, Luqu } from '../environment';
import { decodeConfig } from './config-schema';
import type { DecodedProject } from './config-schema';

type Adapter = SourceAdapter<PortableHttpContract>;
export type AdapterRegistry = ReadonlyMap<string, Adapter>;

function isAdapter(value: unknown): value is Adapter {
  return (
    typeof value === 'object' &&
    value !== null &&
    'kind' in value &&
    typeof value.kind === 'string' &&
    'version' in value &&
    typeof value.version === 'string' &&
    'discover' in value &&
    typeof value.discover === 'function' &&
    'fingerprint' in value &&
    typeof value.fingerprint === 'function'
  );
}

function configuredAdapters(value: unknown): { adapters: readonly Adapter[]; config: unknown } {
  if (typeof value !== 'object' || value === null || !('adapters' in value))
    return { adapters: [], config: value };
  const { adapters, ...config } = value;
  if (adapters === undefined) return { adapters: [], config };
  if (!Array.isArray(adapters) || !adapters.every(isAdapter))
    throw new Error(
      'Config adapters must be an array of source adapters with kind, version, discover and fingerprint',
    );
  return { adapters, config };
}

function adapterRegistry(adapters: readonly Adapter[]): AdapterRegistry {
  const registry = new Map<string, Adapter>();
  for (const adapter of [
    expressSourceAdapter,
    fastifySourceAdapter,
    fiberSourceAdapter,
    ginSourceAdapter,
    ...adapters,
  ]) {
    if (registry.has(adapter.kind))
      throw new Error(`Duplicate source adapter kind: ${adapter.kind}`);
    registry.set(adapter.kind, adapter);
  }
  return registry;
}

export function getAdapter(registry: AdapterRegistry, kind: string): Adapter {
  const adapter = registry.get(kind);
  if (!adapter)
    throw new Error(
      `Unknown source adapter kind: ${kind}; known kinds: ${[...registry.keys()].join(', ')}`,
    );
  return adapter;
}

const identifier = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

function checkProject(name: string, project: DecodedProject): void {
  if (!identifier.test(name)) throw new Error(`Invalid project name: ${name}`);
  if (!project.include.length || project.include.some((glob) => !glob.trim()))
    throw new Error(`Project ${name} requires test include patterns`);
  const services = Object.keys(project.services);
  if (!services.length || services.some((id) => !identifier.test(id)))
    throw new Error(`Project ${name} requires named services`);
}

function isLuqu(value: unknown): value is Luqu<Bindings> {
  return (
    typeof value === 'object' &&
    value !== null &&
    ['use', 'bind', 'with', 'start', 'scope', 'host'].every(
      (method) => method in value && typeof Reflect.get(value, method) === 'function',
    )
  );
}

/**
 * Loads `luqu.config.ts`. A config whose default export is a `luqu` project has no discovery
 * sources or generated files; it only describes infrastructure for `luqu test`.
 */
export async function projects(cwd: string, selected: string | undefined) {
  const file = resolve(cwd, 'luqu.config.ts');
  const loaded = await loadConfigFromFile({ command: 'serve', mode: 'test' }, file, cwd, 'silent');
  if (!loaded) throw new Error(`Cannot load ${file}`);
  if (isLuqu(loaded.config)) {
    if (selected !== undefined)
      throw new Error(`Unknown Luqu project: ${selected}; this config is a single luqu project`);
    return { entries: [], registry: new Map<string, Adapter>(), luqu: loaded.config };
  }
  const { adapters, config: rawConfig } = configuredAdapters(loaded.config);
  const registry = adapterRegistry(adapters);
  const config = decodeConfig(rawConfig);
  const entries = Object.entries(config.projects);
  if (!entries.length) throw new Error('Luqu config requires at least one project');
  for (const [name, project] of entries) checkProject(name, project);
  if (selected === undefined) return { entries, registry, luqu: undefined };
  const match = entries.find(([name]) => name === selected);
  if (!match) throw new Error(`Unknown Luqu project: ${selected}`);
  return { entries: [match], registry, luqu: undefined };
}
