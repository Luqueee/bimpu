import path from 'node:path';
import type { Diagnostic } from '../registry/model';

const relative = (root: string, file: string): string =>
  path.relative(root, file).split(path.sep).join('/');

export function cycleDiagnostics(root: string, edges: Map<string, Set<string>>): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const active = new Set<string>();
  const done = new Set<string>();
  const visit = (file: string, chain: string[]): void => {
    if (active.has(file)) {
      diagnostics.push({
        ruleId: 'DEPS-006',
        path: relative(root, file),
        message: `Dependency cycle: ${[...chain, file].map((item) => relative(root, item)).join(' -> ')}`,
      });
      return;
    }
    if (done.has(file)) return;
    active.add(file);
    for (const dependency of edges.get(file) ?? []) visit(dependency, [...chain, file]);
    active.delete(file);
    done.add(file);
  };
  for (const file of edges.keys()) visit(file, []);
  return diagnostics;
}
