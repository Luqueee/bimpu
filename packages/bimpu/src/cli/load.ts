import { resolve } from 'node:path';
import { loadConfigFromFile } from 'vite';
import type { ConfiguredProject } from '../config';
import { decodeConfig } from './config-schema';

const identifier = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

function checkProject(name: string, project: ConfiguredProject): void {
  if (!identifier.test(name)) throw new Error(`Invalid project name: ${name}`);
  if (!project.include.length || project.include.some((glob) => !glob.trim()))
    throw new Error(`Project ${name} requires test include patterns`);
  const services = Object.keys(project.services);
  if (!services.length || services.some((id) => !identifier.test(id)))
    throw new Error(`Project ${name} requires named services`);
}

export async function projects(cwd: string, selected: string | undefined) {
  const file = resolve(cwd, 'bimpu.config.ts');
  const loaded = await loadConfigFromFile({ command: 'serve', mode: 'test' }, file, cwd, 'silent');
  if (!loaded) throw new Error(`Cannot load ${file}`);
  const config = decodeConfig(loaded.config);
  const entries = Object.entries(config.projects);
  if (!entries.length) throw new Error('Bimpu config requires at least one project');
  for (const [name, project] of entries) checkProject(name, project);
  if (selected === undefined) return entries;
  const match = entries.find(([name]) => name === selected);
  if (!match) throw new Error(`Unknown Bimpu project: ${selected}`);
  return [match];
}
