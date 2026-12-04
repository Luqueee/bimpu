import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { PortableHttpContract } from '@bimpu/contracts';
import { Effect } from 'effect';
import type { ContractImporter, ImportResult } from '@bimpu/discovery';
import { FiberSourceError } from './errors';
import type { FiberSourceOptions } from './model';
import { portableContract } from './portable';
import { decodeReport } from './report';
import { resolveFiberAnalyzer } from './resolve-analyzer';
import { validateOptions, validateReport } from './validate';

const execute = promisify(execFile);

async function runAnalyzer(input: FiberSourceOptions, signal: AbortSignal): Promise<string> {
  const args = [input.root, ...input.operations.flatMap(({ id, path }) => [id, path])];
  try {
    const { stdout } = await execute(resolveFiberAnalyzer(input.analyzer), args, {
      signal,
      encoding: 'utf8',
      timeout: 30_000,
      maxBuffer: 4 * 1024 * 1024,
    });
    return stdout;
  } catch (cause) {
    const stderr =
      cause instanceof Error && 'stderr' in cause && typeof cause.stderr === 'string'
        ? cause.stderr.trim()
        : '';
    throw new FiberSourceError(
      'FIBER_ANALYZER_FAILED',
      stderr || (cause instanceof Error ? cause.message : 'Fiber analyzer process failed'),
      { cause },
    );
  }
}

async function importFiberSource(
  input: FiberSourceOptions,
  signal: AbortSignal,
): Promise<PortableHttpContract> {
  validateOptions(input);
  const output = await runAnalyzer(input, signal);
  const report = decodeReport(JSON.parse(output));
  validateReport(report, input);
  return portableContract(report);
}

export const fiberSourceImporter = {
  id: 'bimpu.fiber-source',
  version: '1',
  sourceFormat: 'fiber-source',
  requiredCapabilities: ['filesystem.read'],
  load: (options) =>
    Effect.runPromise(
      Effect.tryPromise({
        try: async (signal) => ({
          contract: await importFiberSource(options, signal),
          diagnostics: [],
        }),
        catch: (cause) =>
          cause instanceof FiberSourceError
            ? cause
            : new FiberSourceError(
                'FIBER_IMPORT_FAILED',
                cause instanceof Error
                  ? `Could not load Fiber source: ${cause.message}`
                  : 'Could not load Fiber source',
                { cause },
              ),
      }),
    ),
} satisfies ContractImporter<FiberSourceOptions, Promise<ImportResult<PortableHttpContract>>>;
