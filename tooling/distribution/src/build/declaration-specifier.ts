import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export function declarationSpecifier(specifier: string, file: string): string {
  const target = resolve(dirname(file), specifier);
  if (specifier.endsWith('.js')) {
    if (!existsSync(`${target.slice(0, -3)}.d.ts`))
      throw new Error(`Cannot resolve declaration specifier ${specifier} in ${file}`);
    return specifier;
  }
  if (existsSync(`${target}.d.ts`)) return `${specifier}.js`;
  if (existsSync(join(target, 'index.d.ts'))) return `${specifier}/index.js`;
  throw new Error(`Cannot resolve declaration specifier ${specifier} in ${file}`);
}
