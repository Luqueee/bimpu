import path from 'node:path';
import ts from 'typescript';
import type { Diagnostic } from '../registry/model';
import { selectionChecker } from './compiler-options';

const runners = ['it', 'test', 'describe', 'suite'];
const modes = ['skip', 'skipIf', 'only', 'runIf'];
const runnerModules = ['vitest', '@effect/vitest', 'bun:test'];
const selectionAliases = ['fit', 'fdescribe', 'xit', 'xtest', 'xdescribe'];

function member(node: ts.Node): { base: ts.Expression; name: string } | undefined {
  if (ts.isPropertyAccessExpression(node)) return { base: node.expression, name: node.name.text };
  if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) {
    return { base: node.expression, name: node.argumentExpression.text };
  }
  return undefined;
}

type RunnerKind = 'runner' | 'namespace' | 'selection';

function moduleSpecifier(node: ts.Node): ts.StringLiteral | undefined {
  while (node.parent && !ts.isImportDeclaration(node) && !ts.isExportDeclaration(node)) {
    node = node.parent;
  }
  return (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
    node.moduleSpecifier &&
    ts.isStringLiteral(node.moduleSpecifier)
    ? node.moduleSpecifier
    : undefined;
}

function isNamedSpecifier(node: ts.Node): node is ts.ImportSpecifier | ts.ExportSpecifier {
  return ts.isImportSpecifier(node) || ts.isExportSpecifier(node);
}

function moduleMember(
  specifier: ts.StringLiteral,
  name: string,
  checker: ts.TypeChecker,
  seen: Set<ts.Symbol>,
): RunnerKind | undefined {
  if (runnerModules.includes(specifier.text)) {
    if (runners.includes(name)) return 'runner';
    if (selectionAliases.includes(name)) return 'selection';
    return undefined;
  }
  const module = checker.getSymbolAtLocation(specifier);
  const exported = module && checker.getExportsOfModule(module).find((item) => item.name === name);
  return exported ? symbolKind(exported, checker, seen) : undefined;
}

function namespaceMember(
  node: ts.Expression,
  name: string,
  checker: ts.TypeChecker,
  seen: Set<ts.Symbol>,
): RunnerKind | undefined {
  if (!ts.isIdentifier(node)) return undefined;
  const symbol = checker.getSymbolAtLocation(node);
  return symbol ? namespaceSymbolMember(symbol, name, checker, seen) : undefined;
}

function namespaceDeclarationMember(
  declaration: ts.Declaration,
  name: string,
  checker: ts.TypeChecker,
  seen: Set<ts.Symbol>,
): RunnerKind | undefined {
  const specifier = moduleSpecifier(declaration);
  if (specifier && isNamedSpecifier(declaration)) {
    const module = checker.getSymbolAtLocation(specifier);
    const imported =
      module &&
      checker
        .getExportsOfModule(module)
        .find((item) => item.name === (declaration.propertyName ?? declaration.name).text);
    return imported ? namespaceSymbolMember(imported, name, checker, seen) : undefined;
  }
  if (ts.isExportSpecifier(declaration)) {
    const local = checker.getExportSpecifierLocalTargetSymbol(declaration);
    return local ? namespaceSymbolMember(local, name, checker, seen) : undefined;
  }
  if (ts.isVariableDeclaration(declaration) && declaration.initializer) {
    return namespaceMember(declaration.initializer, name, checker, seen);
  }
  return undefined;
}

function namespaceSymbolMember(
  symbol: ts.Symbol,
  name: string,
  checker: ts.TypeChecker,
  seen: Set<ts.Symbol>,
): RunnerKind | undefined {
  if (seen.has(symbol)) return undefined;
  seen.add(symbol);
  for (const declaration of symbol.declarations ?? []) {
    const specifier = moduleSpecifier(declaration);
    if (specifier && (ts.isNamespaceImport(declaration) || ts.isNamespaceExport(declaration))) {
      return moduleMember(specifier, name, checker, seen);
    }
    const result = namespaceDeclarationMember(declaration, name, checker, seen);
    if (result) return result;
  }
  return undefined;
}

function bindingKind(
  declaration: ts.Declaration,
  checker: ts.TypeChecker,
  seen: Set<ts.Symbol>,
): RunnerKind | undefined {
  if (!ts.isBindingElement(declaration) || !ts.isObjectBindingPattern(declaration.parent)) {
    return undefined;
  }
  const variable = declaration.parent.parent;
  const name = declaration.propertyName ?? declaration.name;
  if (
    ts.isVariableDeclaration(variable) &&
    variable.initializer &&
    ts.isIdentifier(name) &&
    modes.includes(name.text) &&
    expressionKind(variable.initializer, checker, seen) === 'runner'
  ) {
    return 'selection';
  }
  return undefined;
}

function isRunnerNamespace(
  declaration: ts.Declaration,
  specifier: ts.StringLiteral | undefined,
): boolean {
  return (
    !!specifier &&
    (ts.isNamespaceImport(declaration) || ts.isNamespaceExport(declaration)) &&
    runnerModules.includes(specifier.text)
  );
}

function declarationKind(
  declaration: ts.Declaration,
  checker: ts.TypeChecker,
  seen: Set<ts.Symbol>,
): RunnerKind | undefined {
  const specifier = moduleSpecifier(declaration);
  if (isRunnerNamespace(declaration, specifier)) return 'namespace';
  if (specifier && isNamedSpecifier(declaration)) {
    return moduleMember(
      specifier,
      (declaration.propertyName ?? declaration.name).text,
      checker,
      seen,
    );
  }
  if (ts.isExportSpecifier(declaration)) {
    const local = checker.getExportSpecifierLocalTargetSymbol(declaration);
    return local ? symbolKind(local, checker, seen) : undefined;
  }
  if (ts.isVariableDeclaration(declaration) && declaration.initializer) {
    return expressionKind(declaration.initializer, checker, seen);
  }
  return bindingKind(declaration, checker, seen);
}

function symbolKind(
  symbol: ts.Symbol,
  checker: ts.TypeChecker,
  seen: Set<ts.Symbol>,
): RunnerKind | undefined {
  if (seen.has(symbol)) return undefined;
  seen.add(symbol);
  for (const declaration of symbol.declarations ?? []) {
    const result = declarationKind(declaration, checker, seen);
    if (result) return result;
  }
  return undefined;
}

function identifierKind(
  node: ts.Identifier,
  checker: ts.TypeChecker,
  seen: Set<ts.Symbol>,
): RunnerKind | undefined {
  const symbol = checker.getSymbolAtLocation(node);
  if (symbol) return symbolKind(symbol, checker, seen);
  if (runners.includes(node.text)) return 'runner';
  if (selectionAliases.includes(node.text)) return 'selection';
  return undefined;
}

function expressionKind(
  node: ts.Expression,
  checker: ts.TypeChecker,
  seen: Set<ts.Symbol>,
): RunnerKind | undefined {
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isCallExpression(node)
  ) {
    return expressionKind(node.expression, checker, seen);
  }
  const access = member(node);
  if (access) {
    const baseKind = expressionKind(access.base, checker, new Set(seen));
    if (baseKind === 'runner') return modes.includes(access.name) ? 'selection' : 'runner';
    return namespaceMember(access.base, access.name, checker, seen);
  }
  return ts.isIdentifier(node) ? identifierKind(node, checker, seen) : undefined;
}

function isSelectionBinding(node: ts.Node, checker: ts.TypeChecker): boolean {
  if (!ts.isBindingElement(node) || !ts.isObjectBindingPattern(node.parent)) return false;
  const name = node.propertyName ?? node.name;
  const owner = node.parent.parent;
  return Boolean(
    ts.isIdentifier(name) &&
    modes.includes(name.text) &&
    ts.isVariableDeclaration(owner) &&
    owner.initializer &&
    expressionKind(owner.initializer, checker, new Set()) === 'runner',
  );
}

function isSelectionCall(node: ts.Node, checker: ts.TypeChecker): boolean {
  if (!ts.isCallExpression(node) || ts.isCallExpression(node.expression)) return false;
  const call = node.expression;
  const access = member(call);
  return (
    expressionKind(call, checker, new Set()) === 'selection' &&
    (!access || expressionKind(access.base, checker, new Set()) !== 'runner')
  );
}

function isSelection(node: ts.Node, checker: ts.TypeChecker): boolean {
  const access = member(node);
  return (
    (!!access &&
      modes.includes(access.name) &&
      expressionKind(access.base, checker, new Set()) === 'runner') ||
    isSelectionBinding(node, checker) ||
    isSelectionCall(node, checker)
  );
}

export function testSelectionDiagnostics(source: ts.SourceFile, root: string): Diagnostic[] {
  const checker = selectionChecker(source);
  const diagnostics: Diagnostic[] = [];
  const visit = (node: ts.Node): void => {
    if (isSelection(node, checker)) {
      const point = source.getLineAndCharacterOfPosition(node.getStart(source));
      diagnostics.push({
        ruleId: 'POLICY-002',
        path: path.relative(root, source.fileName).split(path.sep).join('/'),
        line: point.line + 1,
        column: point.character + 1,
        actual: node.getText(source),
        message:
          'Remove focused or conditional test selection; use a reviewed exception for necessary skips.',
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return diagnostics;
}
