import { resolve } from 'node:path';
import ts from 'typescript';
import type { DistributionPackage } from '../workspaces';

function imports(text: string, file: string): Map<string, Set<string>> {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const result = new Map<string, Set<string>>();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier))
      continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    const names = result.get(statement.moduleSpecifier.text) ?? new Set<string>();
    for (const element of bindings.elements) names.add((element.propertyName ?? element.name).text);
    result.set(statement.moduleSpecifier.text, names);
  }
  return result;
}
function checkExports(
  checker: ts.TypeChecker,
  module: ts.Symbol,
  specifier: string,
  coverage: { typeImports: Map<string, Set<string>>; runtimeImports: Map<string, Set<string>> },
): void {
  for (const symbol of checker.getExportsOfModule(module)) {
    const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
    if (!coverage.typeImports.get(specifier)?.has(symbol.name))
      throw new Error(`Missing typed consumer coverage: ${specifier} ${symbol.name}`);
    if (
      target.flags & ts.SymbolFlags.Value &&
      !coverage.runtimeImports.get(specifier)?.has(symbol.name)
    )
      throw new Error(`Missing runtime consumer coverage: ${specifier} ${symbol.name}`);
  }
}
export function checkConsumerCoverage(
  root: string,
  packages: DistributionPackage[],
  typed: string,
  runtime: string,
): void {
  const typeImports = imports(typed, 'consumer.ts');
  const runtimeImports = imports(runtime, 'consumer.mjs');
  const entries = packages.flatMap((item) => item.entries.map((entry) => ({ item, entry })));
  const files = entries.map(({ entry }) => resolve(root, entry.output.replace(/\.js$/, '.d.ts')));
  const program = ts.createProgram(files, {
    noEmit: true,
    skipLibCheck: true,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
  });
  const checker = program.getTypeChecker();
  for (const [index, { item, entry }] of entries.entries()) {
    const source = program.getSourceFile(files[index] ?? '');
    const module = source && checker.getSymbolAtLocation(source);
    if (!module) throw new Error(`Missing declaration for ${item.name}:${entry.name}`);
    const specifier = item.name + (entry.name === '.' ? '' : entry.name.slice(1));
    if (!typeImports.has(specifier)) throw new Error(`Missing typed consumer entry: ${specifier}`);
    checkExports(checker, module, specifier, { typeImports, runtimeImports });
  }
}
