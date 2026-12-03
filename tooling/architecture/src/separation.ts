import { readdirSync } from 'node:fs';
import path from 'node:path';
import type { Diagnostic } from './model';

const skipped = new Set(['.git', 'node_modules', 'dist', 'build', 'coverage', '.turbo']);
const sourceExtensions = new Set(['.ts', '.tsx', '.mts', '.cts']);
function isTestFile(file: string): boolean {
  return (
    /(?:\.test|\.spec)(?:-d)?\.[cm]?tsx?$/.test(file) ||
    file
      .split(path.sep)
      .some((part) => ['test', 'tests', 'typetest', 'fixture', 'fixtures'].includes(part))
  );
}
function isApprovedTestLocation(file: string): boolean {
  const normalized = file.split(path.sep).join('/');
  if (/\.test-d\.[cm]?tsx?$/.test(normalized))
    return (
      /^packages\/.+\/typetest\//.test(normalized) || /^tooling\/[^/]+\/typetest\//.test(normalized)
    );
  return (
    /^tests\/(?:integration|conformance|e2e|distribution|fixtures)\//.test(normalized) ||
    /^tooling\/[^/]+\/test\//.test(normalized) ||
    /^packages\/.+\/(?:test|typetest)\//.test(normalized)
  );
}
function scan(directory: string, root: string, result: string[], links: string[]): void {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (skipped.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) {
      links.push(path.relative(root, absolute).split(path.sep).join('/'));
      continue;
    }
    if (entry.isDirectory()) {
      scan(absolute, root, result, links);
      continue;
    }
    if (entry.isFile() && sourceExtensions.has(path.extname(entry.name)))
      result.push(path.relative(root, absolute).split(path.sep).join('/'));
  }
}
export function repositorySources(root: string): string[] {
  const files: string[] = [];
  scan(root, root, files, []);
  return files.map((file) => path.join(root, file));
}
export function separationDiagnostics(root: string, authorizedSources: string[]): Diagnostic[] {
  const files: string[] = [];
  const links: string[] = [];
  scan(root, root, files, links);
  const diagnostics: Diagnostic[] = links.map((file) => ({
    ruleId: 'STRUCT-004',
    path: file,
    message: 'Repository source paths must not be hidden behind symlinks.',
  }));
  const authorized = new Set(
    authorizedSources.map((file) => path.relative(root, file).split(path.sep).join('/')),
  );
  for (const file of files) {
    const test = isTestFile(file);
    if (file.split('/').some((part) => part.startsWith('.')))
      diagnostics.push({
        ruleId: 'STRUCT-007',
        path: file,
        message: 'TypeScript source must not be stored in hidden paths.',
      });
    if (test && !isApprovedTestLocation(file))
      diagnostics.push({
        ruleId: 'STRUCT-005',
        path: file,
        message:
          'Tests must use a designated root tests category or a package/tool test or typetest directory.',
      });
    const underSource = file.split('/').includes('src');
    if (test && underSource)
      diagnostics.push({
        ruleId: 'STRUCT-006',
        path: file,
        message: 'Test source must not be stored under a production src directory.',
      });
    if (!test && !authorized.has(file))
      diagnostics.push({
        ruleId: 'STRUCT-007',
        path: file,
        message: 'Production TypeScript must live under an authorized src directory.',
      });
  }
  return diagnostics;
}
