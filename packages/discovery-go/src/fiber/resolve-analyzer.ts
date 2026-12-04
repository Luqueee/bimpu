import { accessSync, constants, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isAbsolute } from 'node:path';

/** Resolve the installed platform helper, or use an explicit absolute executable path. */
export function resolveFiberAnalyzer(analyzer?: string): string {
  if (analyzer !== undefined) {
    if (!isAbsolute(analyzer)) throw new Error('Analyzer must be an absolute path');
    try {
      accessSync(analyzer, constants.X_OK);
      if (!statSync(analyzer).isFile()) throw new Error('Not a file');
    } catch (cause) {
      throw new Error(
        `Fiber analyzer at ${analyzer} is missing or not executable; build a helper or choose another source.analyzer`,
        { cause },
      );
    }
    return analyzer;
  }
  const target = `${process.platform}-${process.arch}`;
  if (target !== 'linux-x64' && target !== 'darwin-arm64')
    throw new Error(
      `No Fiber analyzer is available for ${target}; build a helper and set source.analyzer to its path`,
    );
  try {
    const require = createRequire(import.meta.url);
    const path =
      target === 'linux-x64'
        ? require.resolve('@bimpu/discovery-go-linux-x64/bin/bimpu-go-discovery')
        : require.resolve('@bimpu/discovery-go-darwin-arm64/bin/bimpu-go-discovery');
    accessSync(path, constants.X_OK);
    if (!statSync(path).isFile()) throw new Error('Not a file');
    return path;
  } catch (cause) {
    throw new Error(
      `Fiber analyzer for ${target} is missing or not executable; install @bimpu/discovery-go-${target} or build a helper and set source.analyzer to its path`,
      { cause },
    );
  }
}
