import { readdirSync } from 'node:fs';
import path from 'node:path';
import type { Diagnostic } from '../registry/model';

const skipped: Record<string, true> = {
  '.git': true,
  node_modules: true,
  dist: true,
  build: true,
  coverage: true,
  '.turbo': true,
};

function skippedLink(name: string, inSource: boolean): boolean {
  return Boolean(skipped[name]) && (inSource || !['node_modules', '.git'].includes(name));
}

function hiddenSource(file: string, name: string, inSource: boolean): boolean {
  return (
    inSource && file.split('/').some((part) => part.startsWith('.')) && /\.[cm]?tsx?$/.test(name)
  );
}

function inspect(directory: string, root: string, diagnostics: Diagnostic[]): void {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    const file = path.relative(root, absolute).split(path.sep).join('/');
    const inSource = file.split('/').includes('src');
    if (entry.isSymbolicLink()) {
      if (skippedLink(entry.name, inSource))
        diagnostics.push({
          ruleId: 'STRUCT-004',
          path: file,
          message: 'Repository source paths must not be hidden behind symlinks.',
        });
      continue;
    }
    if (entry.isDirectory()) {
      if (!skipped[entry.name] || (inSource && entry.name !== 'node_modules'))
        inspect(absolute, root, diagnostics);
      continue;
    }
    if (entry.isFile() && hiddenSource(file, entry.name, inSource))
      diagnostics.push({
        ruleId: 'STRUCT-007',
        path: file,
        message: 'TypeScript source must not be stored in hidden paths.',
      });
  }
}

export function sourceEscapeDiagnostics(root: string): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  inspect(root, root, diagnostics);
  return diagnostics;
}
