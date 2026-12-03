import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';

const packages = [
  'packages/core',
  'packages/contracts',
  'packages/adapters/http',
  'packages/bimpu',
];
const root = resolve(import.meta.dirname, '../../..');
for (const packagePath of packages)
  rmSync(resolve(root, packagePath, 'dist'), { recursive: true, force: true });

execFileSync(
  resolve(root, 'node_modules/.bin/tsc'),
  ['-b', ...packages, '--force', '--emitDeclarationOnly'],
  {
    cwd: root,
    stdio: 'inherit',
  },
);
function declarationSpecifier(specifier: string, file: string): string {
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

function rewriteDeclarations(directory: string): void {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      rewriteDeclarations(path);
      continue;
    }
    if (!entry.name.endsWith('.d.ts')) continue;
    const text = readFileSync(path, 'utf8');
    const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
    const replacements: { start: number; end: number; value: string }[] = [];
    function visit(node: ts.Node): void {
      let specifier: ts.Node | undefined;
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
        specifier = node.moduleSpecifier;
      if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument))
        specifier = node.argument.literal;
      if (specifier && ts.isStringLiteral(specifier) && specifier.text.startsWith('.')) {
        const value = declarationSpecifier(specifier.text, path);
        replacements.push({
          start: specifier.getStart(source) + 1,
          end: specifier.end - 1,
          value,
        });
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
    let output = text;
    for (const replacement of replacements.toReversed()) {
      output =
        output.slice(0, replacement.start) + replacement.value + output.slice(replacement.end);
    }
    if (output !== text) writeFileSync(path, output);
  }
}

for (const packagePath of packages) {
  rewriteDeclarations(resolve(root, packagePath, 'dist'));
  execFileSync(
    'bun',
    [
      'build',
      `${packagePath}/src/index.ts`,
      '--target=node',
      '--format=esm',
      '--packages=external',
      `--outfile=${packagePath}/dist/index.js`,
    ],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
}
