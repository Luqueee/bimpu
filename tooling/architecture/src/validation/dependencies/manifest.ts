import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Diagnostic, PackageRecord } from '../registry/model';

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function declaresDependency(root: string, item: PackageRecord, name: string): boolean {
  let manifest: unknown;
  try {
    manifest = JSON.parse(readFileSync(path.join(root, item.path, 'package.json'), 'utf8'));
  } catch {
    return true;
  }
  if (!object(manifest)) return false;
  if (object(manifest.dependencies) && name in manifest.dependencies) return true;
  // An optional peer is declared (consumers choose to install it) and is loaded lazily.
  const meta = object(manifest.peerDependenciesMeta)
    ? manifest.peerDependenciesMeta[name]
    : undefined;
  return (
    object(manifest.peerDependencies) &&
    name in manifest.peerDependencies &&
    object(meta) &&
    meta.optional === true
  );
}
export function manifestDiagnostics(
  item: PackageRecord,
  manifest: Record<string, unknown>,
): Diagnostic[] {
  const file = `${item.path}/package.json`;
  const exports = manifest.exports;
  const expected = new Map(
    item.entryPoints.map((entry) => {
      const source = path.posix.relative(`${item.path}/src`, entry).replace(/\.ts$/, '');
      const subpath = source === 'index' ? '.' : `./${source.replace(/\/index$/, '')}`;
      return [subpath, source] as const;
    }),
  );
  if (!object(exports) || Object.keys(exports).length !== expected.size)
    return [
      {
        ruleId: 'EXPORT-004',
        path: file,
        message: 'Manifest exports must exactly match registered public entry points.',
      },
    ];
  const diagnostics: Diagnostic[] = [];
  for (const [key, source] of expected) {
    const conditions = exports[key];
    if (
      !object(conditions) ||
      Object.keys(conditions).length !== 2 ||
      conditions.types !== `./dist/${source}.d.ts` ||
      conditions.import !== `./dist/${source}.js`
    )
      diagnostics.push({
        ruleId: 'EXPORT-004',
        path: file,
        actual: key,
        message:
          'Public exports must map registered entries to explicit types and ESM build artifacts.',
      });
  }
  return diagnostics;
}
