import type { ServiceProcess } from './model';

export function orderServices(
  services: Readonly<Record<string, ServiceProcess>>,
): readonly (readonly [string, ServiceProcess])[] {
  const ordered: [string, ServiceProcess][] = [];
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const path: string[] = [];
  function visit(name: string): void {
    const service = Object.hasOwn(services, name) ? services[name] : undefined;
    if (!service) throw new Error(`Missing service dependency: ${name}`);
    if (visiting.has(name))
      throw new Error(`Service dependency cycle: ${[...path, name].join(' -> ')}`);
    if (visited.has(name)) return;
    visiting.add(name);
    path.push(name);
    for (const value of Object.values(service.env ?? {})) {
      if (typeof value !== 'string') visit(value.service);
    }
    path.pop();
    visiting.delete(name);
    visited.add(name);
    ordered.push([name, service]);
  }
  for (const name of Object.keys(services)) visit(name);
  return ordered;
}
