import path from 'node:path';
import ts from 'typescript';
import type { Diagnostic } from '../model';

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

function runnerModule(node: ts.Node): boolean {
  while (node.parent && !ts.isImportDeclaration(node)) node = node.parent;
  return (
    ts.isImportDeclaration(node) &&
    ts.isStringLiteral(node.moduleSpecifier) &&
    runnerModules.includes(node.moduleSpecifier.text)
  );
}

function isRunnerNamespace(node: ts.Expression, checker: ts.TypeChecker): boolean {
  if (!ts.isIdentifier(node)) return false;
  const symbol = checker.getSymbolAtLocation(node);
  return (
    symbol?.declarations?.some(
      (declaration) => ts.isNamespaceImport(declaration) && runnerModule(declaration),
    ) ?? false
  );
}

function runnerAccess(
  access: { base: ts.Expression; name: string },
  checker: ts.TypeChecker,
  seen: Set<ts.Symbol>,
): boolean {
  if (isRunnerNamespace(access.base, checker)) return runners.includes(access.name);
  return isRunner(access.base, checker, seen);
}

function isRunner(node: ts.Expression, checker: ts.TypeChecker, seen: Set<ts.Symbol>): boolean {
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isNonNullExpression(node)
  ) {
    return isRunner(node.expression, checker, seen);
  }
  if (ts.isCallExpression(node)) return isRunner(node.expression, checker, seen);
  const access = member(node);
  if (access) return runnerAccess(access, checker, seen);
  if (!ts.isIdentifier(node)) return false;
  const symbol = checker.getSymbolAtLocation(node);
  if (!symbol) return runners.includes(node.text);
  if (seen.has(symbol)) return false;
  seen.add(symbol);
  return (symbol.declarations ?? []).some((declaration) => {
    if (ts.isImportSpecifier(declaration)) {
      return (
        runnerModule(declaration) &&
        runners.includes((declaration.propertyName ?? declaration.name).text)
      );
    }
    return (
      ts.isVariableDeclaration(declaration) &&
      !!declaration.initializer &&
      isRunner(declaration.initializer, checker, seen)
    );
  });
}

function isSelectionAlias(
  node: ts.Expression,
  checker: ts.TypeChecker,
  seen: Set<ts.Symbol>,
): boolean {
  const access = member(node);
  if (access) {
    return isRunnerNamespace(access.base, checker) && selectionAliases.includes(access.name);
  }
  if (!ts.isIdentifier(node)) return false;
  const symbol = checker.getSymbolAtLocation(node);
  if (!symbol) return selectionAliases.includes(node.text);
  if (seen.has(symbol)) return false;
  seen.add(symbol);
  return (symbol.declarations ?? []).some((declaration) => {
    if (ts.isImportSpecifier(declaration)) {
      return (
        runnerModule(declaration) &&
        selectionAliases.includes((declaration.propertyName ?? declaration.name).text)
      );
    }
    return (
      ts.isVariableDeclaration(declaration) &&
      !!declaration.initializer &&
      isSelectionAlias(declaration.initializer, checker, seen)
    );
  });
}

export function testSelectionDiagnostics(source: ts.SourceFile, root: string): Diagnostic[] {
  const host = ts.createCompilerHost({ noLib: true, noResolve: true });
  host.getSourceFile = (file) => (file === source.fileName ? source : undefined);
  const checker = ts
    .createProgram([source.fileName], { noLib: true, noResolve: true }, host)
    .getTypeChecker();
  const diagnostics: Diagnostic[] = [];
  const visit = (node: ts.Node): void => {
    const access = member(node);
    if (
      (access && modes.includes(access.name) && isRunner(access.base, checker, new Set())) ||
      (ts.isCallExpression(node) && isSelectionAlias(node.expression, checker, new Set()))
    ) {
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
