import { spawn } from 'node:child_process';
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
  /** Test runner for a `luqu` project (`luqu test`): `vitest` (default) or `node:test`. */
  readonly runner?: 'vitest' | 'node:test';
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

/** Runs `node --test` in `cwd`; each file reads the outputs of the resources from `LUQU_OUTPUTS`. */
function runNodeTest(cwd: string, outputs: unknown, signal: AbortSignal): Promise<void> {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, ['--test'], {
      cwd,
      signal,
      stdio: 'inherit',
      env: { ...process.env, LUQU_OUTPUTS: JSON.stringify(outputs) },
    });
    child.once('error', fail);
    child.once('close', (code) =>
      code === 0 ? done() : fail(new Error(`node --test failed with exit code ${code}`)),
    );
  });
}

/**
 * Runs the tests of a `luqu` project: acquires every resource once, in this process, and hands
 * their outputs to the test processes, which attach with `Luqu.test`.
 */
async function runLuqu(
  luqu: Luqu<Bindings>,
  options: { readonly cwd: string; readonly runner: string; readonly signal: AbortSignal },
): Promise<void> {
  const host = await luqu.host(undefined, { signal: options.signal });
  try {
    if (options.runner === 'node:test')
      return await runNodeTest(options.cwd, host.outputs, options.signal);
    await startVitest([], {
      root: options.cwd,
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
  if (luqu) return runLuqu(luqu, { cwd, runner: options.runner ?? 'vitest', signal });
  for (const [name, project] of entries) {
    signal.throwIfAborted();
    await runProject({ cwd, name, project, registry, signal });
  }
}

/**
 * Reads the schema of a database binding of a `luqu` project and writes `.luqu/<name>/schema.ts`
 * (`luqu introspect <name>`); with `check` it only compares.
 */
export async function introspectProject(
  options: CommandOptions & { readonly name: string; readonly check: boolean },
): Promise<void> {
  const { cwd, luqu, signal } = await context(options);
  if (!luqu)
    throw new Error('luqu introspect needs a config whose default export is a luqu project');
  const { path, stale } = await luqu.introspect(options.name, {
    dir: resolve(cwd, '.luqu'),
    check: options.check,
    cwd,
    signal,
  });
  if (stale) throw new Error(`${path} is out of date. Run luqu introspect ${options.name}.`);
  console.log(`${options.check ? 'Up to date' : 'Wrote'} ${path}`);
}
