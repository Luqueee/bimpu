import path from 'node:path';
import ts from 'typescript';
import type { Registry } from '../registry/model';
import { moduleFor } from '../edge-policy';

type OwnershipContext = { program: ts.Program; registry: Registry; root: string };
type Selection = string[] | null | undefined;

function declarationNames(node: ts.ImportDeclaration | ts.ExportDeclaration): Selection {
  if (ts.isExportDeclaration(node)) {
    if (!node.exportClause || !ts.isNamedExports(node.exportClause)) return null;
    return node.exportClause.elements.map((item) => (item.propertyName ?? item.name).text);
  }
  const clause = node.importClause;
  if (!clause || clause.name || !clause.namedBindings || !ts.isNamedImports(clause.namedBindings))
    return null;
  return clause.namedBindings.elements.map((item) => (item.propertyName ?? item.name).text);
}

function importTypeNames(node: ts.ImportTypeNode): Selection {
  if (!node.qualifier) return null;
  let name = node.qualifier;
  while (ts.isQualifiedName(name)) name = name.left;
  return [name.text];
}

function selectedNames(node: ts.Node, specifier: string): Selection {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
    const target = node.moduleSpecifier;
    if (target && ts.isStringLiteralLike(target) && target.text === specifier)
      return declarationNames(node);
  }
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
    const target = node.argument.literal;
    if (ts.isStringLiteralLike(target) && target.text === specifier) return importTypeNames(node);
  }
  return otherSelection(node, specifier);
}

function otherSelection(node: ts.Node, specifier: string): Selection {
  if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
    const target = node.moduleReference.expression;
    if (target && ts.isStringLiteralLike(target) && target.text === specifier) return null;
  }
  return callSelection(node, specifier);
}

function callSelection(node: ts.Node, specifier: string): Selection {
  if (!ts.isCallExpression(node)) return undefined;
  const dynamic = node.expression.kind === ts.SyntaxKind.ImportKeyword;
  const requireCall = ts.isIdentifier(node.expression) && node.expression.text === 'require';
  const target = node.arguments[0];
  if (
    (dynamic || requireCall) &&
    target &&
    ts.isStringLiteralLike(target) &&
    target.text === specifier
  )
    return null;
  return undefined;
}

function selection(source: ts.SourceFile, specifier: string): Selection {
  const names: string[] = [];
  let conservative = false;
  const visit = (node: ts.Node): void => {
    const selected = selectedNames(node, specifier);
    if (selected === null) conservative = true;
    else if (selected) names.push(...selected);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return conservative ? undefined : names;
}

function symbolOwners(symbol: ts.Symbol, context: OwnershipContext): string[] | null {
  const checker = context.program.getTypeChecker();
  const resolved = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
  if (resolved.flags & (ts.SymbolFlags.ValueModule | ts.SymbolFlags.NamespaceModule)) return null;
  if (!resolved.declarations?.length) return null;
  const owners: string[] = [];
  for (const declaration of resolved.declarations) {
    const file = path.resolve(declaration.getSourceFile().fileName);
    const owner = moduleFor(file, context.registry.modules, context.root);
    if (!owner) return null;
    owners.push(owner.id);
  }
  return owners;
}

function unresolvedWildcard(
  barrel: ts.SourceFile,
  checker: ts.TypeChecker,
  seen: Set<string>,
): boolean {
  if (seen.has(barrel.fileName)) return false;
  seen.add(barrel.fileName);
  for (const statement of barrel.statements) {
    if (!ts.isExportDeclaration(statement) || statement.exportClause || !statement.moduleSpecifier)
      continue;
    const symbol = checker.getSymbolAtLocation(statement.moduleSpecifier);
    const source = symbol?.declarations?.find(ts.isSourceFile);
    if (!source || unresolvedWildcard(source, checker, seen)) return true;
  }
  return false;
}

function initialOwners(target: string, context: OwnershipContext, names: Selection): Set<string> {
  if (names) return new Set();
  const record = context.registry.packages.find((item) =>
    item.entryPoints.some((entry) => path.resolve(context.root, entry) === target),
  );
  return new Set(record?.modules ?? []);
}

function collectOwners(
  selected: (ts.Symbol | undefined)[],
  context: OwnershipContext,
  owners: Set<string>,
): Selection {
  for (const exported of selected) {
    if (!exported) return null;
    const resolved = symbolOwners(exported, context);
    if (!resolved) return null;
    for (const owner of resolved) owners.add(owner);
  }
  return [...owners];
}

export function barrelOwners(
  source: ts.SourceFile,
  specifier: string,
  target: string,
  context: OwnershipContext,
): Selection {
  const names = selection(source, specifier);
  const barrel = context.program.getSourceFile(target);
  if (!barrel || (names && names.length === 0)) return null;
  const checker = context.program.getTypeChecker();
  if (!names && unresolvedWildcard(barrel, checker, new Set())) return null;
  const symbol = checker.getSymbolAtLocation(barrel);
  if (!symbol) return null;
  const exports = checker.getExportsOfModule(symbol);
  const owners = initialOwners(target, context, names);
  if (!names && owners.size === 0) return null;
  const selected = names
    ? names.map((name) => exports.find((item) => item.name === name))
    : exports;
  return collectOwners(selected, context, owners);
}
