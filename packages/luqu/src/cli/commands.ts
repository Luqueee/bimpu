import { realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { withEnvironment } from '@luqu/runtime';
import { startVitest } from 'vitest/node';
import { projects } from './load';
import { prepare, staleFiles } from './prepare';
import type { Bindings, Luqu } from '../environment';
import type { DecodedProject } from './config-schema';
import type { AdapterRegistry } from './load';

/** Options shared by every command: the same defaults as running `luqu` in a shell. */
export interface CommandOptions {
  /** Project directory holding `luqu.config.ts`; defaults to the working directory. */
  readonly cwd?: string;
  /** Process only this configured project; defaults to all of them in config order. */
  readonly project?: string;
  readonly signal?: AbortSignal;
}

export interface GeneratedProject {
  readonly project: string;
  /** Project-relative paths written or confirmed up to date. */
  readonly files: readonly string[];
}

export interface CheckedProject {
  readonly project: string;
  /** Project-relative paths that are missing or differ from a fresh generation. */
  readonly stale: readonly string[];
}

async function context(options: CommandOptions) {
  const cwd = await realpath(options.cwd ?? process.cwd());
  const { entries, registry, luqu } = await projects(cwd, options.project);
  return { cwd, entries, registry, luqu, signal: options.signal ?? new AbortController().signal };
}

/** Discovers the services of each project and writes its generated clients (`luqu generate`). */
export async function generateProjects(
  options: CommandOptions = {},
): Promise<readonly GeneratedProject[]> {
  const { cwd, entries, registry, signal } = await context(options);
  const generated: GeneratedProject[] = [];
  for (const [name, project] of entries) {
    signal.throwIfAborted();
    const { files } = await prepare({ cwd, name, project, registry, signal });
    generated.push({ project: name, files });
  }
  return generated;
}

/** Compares generated files with a fresh generation without writing anything (`luqu generate --check`). */
export async function checkProjects(
  options: CommandOptions = {},
): Promise<readonly CheckedProject[]> {
  const { cwd, entries, registry, signal } = await context(options);
  const checked: CheckedProject[] = [];
  for (const [name, project] of entries) {
    signal.throwIfAborted();
    checked.push({
      project: name,
      stale: await staleFiles({ cwd, name, project, registry, signal }),
    });
  }
  return checked;
}

async function runProject(options: {
  readonly cwd: string;
  readonly name: string;
  readonly project: DecodedProject;
  readonly registry: AdapterRegistry;
  readonly signal: AbortSignal;
}): Promise<void> {
  const { cwd, name, project, signal } = options;
  const { manifest } = await prepare(options);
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

/**
 * Runs the tests of a `luqu` project: acquires every resource once, in this process, and hands
 * their outputs to the Vitest workers, which attach with `Luqu.test`.
 */
async function runLuqu(luqu: Luqu<Bindings>, cwd: string, signal: AbortSignal): Promise<void> {
  const host = await luqu.host(undefined, { signal });
  try {
    await startVitest([], {
      root: cwd,
      run: true,
      config: false,
      provide: { luquOutputs: host.outputs },
    });
  } finally {
    await host.close();
  }
}

/**
 * Generates and runs the tests (`luqu test`). A config that exports a `luqu` project acquires its
 * resources and runs every test file; a project config starts its services and runs its includes.
 */
export async function testProjects(options: CommandOptions = {}): Promise<void> {
  const { cwd, entries, registry, luqu, signal } = await context(options);
  if (luqu) return runLuqu(luqu, cwd, signal);
  for (const [name, project] of entries) {
    signal.throwIfAborted();
    await runProject({ cwd, name, project, registry, signal });
  }
}
