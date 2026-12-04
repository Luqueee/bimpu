import { resolve } from 'node:path';
import { withEnvironment } from '@luqu/runtime';
import { startVitest } from 'vitest/node';
import { prepare } from './prepare';
import type { DecodedProject } from './config-schema';
import type { AdapterRegistry } from './load';

interface RunOptions {
  readonly cwd: string;
  readonly name: string;
  readonly project: DecodedProject;
  readonly registry: AdapterRegistry;
  readonly signal: AbortSignal;
}

export async function runProject(options: RunOptions): Promise<void> {
  const { cwd, name, project, signal } = options;
  const manifest = await prepare(options);
  const services = Object.fromEntries(
    Object.entries(project.services).map(([id, config]) => [
      id,
      { ...config.process, cwd: resolve(cwd, config.process.cwd) },
    ]),
  );
  await withEnvironment(
    services,
    async (urls) => {
      await startVitest([], {
        root: cwd,
        run: true,
        config: false,
        include: [...project.include],
        provide: { luquSession: { project: name, manifest, urls } },
      });
    },
    signal,
  );
}
