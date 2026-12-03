import type { Diagnostic, ModuleRecord, Registry } from './model';

export function moduleCycleDiagnostics(registry: Registry): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const visited = new Set<string>();
  const active = new Set<string>();
  const modules = new Map(registry.modules.map((item) => [item.id, item]));
  function visit(item: ModuleRecord): void {
    if (visited.has(item.id)) return;
    visited.add(item.id);
    active.add(item.id);
    for (const id of item.allowedModules) {
      const target = modules.get(id);
      if (!target) continue;
      if (active.has(id)) {
        diagnostics.push({
          ruleId: 'MODULE-011',
          path: item.path,
          actual: id,
          message: 'Circular module dependency is forbidden; remove the cycle from the registry.',
        });
      } else {
        visit(target);
      }
    }
    active.delete(item.id);
  }
  for (const item of registry.modules) visit(item);
  return diagnostics;
}
