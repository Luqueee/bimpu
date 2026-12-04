import { resolve } from 'node:path';
import { withEnvironment } from '@bimpu/runtime';
import { startVitest } from 'vitest/node';
import { prepare } from './prepare';
import type { ConfiguredProject } from '../config';

interface RunOptions {
  readonly cwd: string;
  readonly name: string;
  readonly project: ConfiguredProject;
  readonly signal: AbortSignal;
}

export async function runProject({ cwd, name, project, signal }: RunOptions): Promise<void> {
  const manifest = await prepare(cwd, name, project);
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
        provide: { bimpuSession: { project: name, manifest, urls } },
      });
    },
    signal,
  );
}
