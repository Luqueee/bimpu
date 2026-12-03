import path from 'node:path';
import ts from 'typescript';
import type { Diagnostic, Registry } from '../registry/model';
import { moduleFor, packageFor } from '../edge-policy';

const runners: Record<string, true> = {
  runPromise: true,
  runPromiseExit: true,
  runSync: true,
  runSyncExit: true,
  runFork: true,
  runCallback: true,
};
const platforms: Record<string, true> = {
  process: true,
  Bun: true,
  Deno: true,
  fetch: true,
  WebSocket: true,
  XMLHttpRequest: true,
};
const ioModules =
  /^(?:node:)?(?:fs|net|http|https|http2|tls|dgram|child_process|worker_threads|cluster|process)(?:\/|$)/;

type EffectImports = {
  namespaces: Set<string>;
  functions: Set<string>;
  packages: Set<string>;
};

function unwrapExpression(node: ts.Node): ts.Node {
  while (
    ts.isParenthesizedExpression(node) ||
    ts.isAwaitExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isTypeAssertionExpression(node) ||
    ts.isSatisfiesExpression(node)
  )
    node = node.expression;
  return node;
}

function propertyName(node: ts.Node): string | undefined {
  if (ts.isIdentifier(node) || ts.isStringLiteralLike(node)) return node.text;
  if (ts.isComputedPropertyName(node) && ts.isStringLiteralLike(node.expression))
    return node.expression.text;
  return undefined;
}

function member(node: ts.Node): { expression: ts.Expression; name: string } | undefined {
  if (ts.isPropertyAccessExpression(node))
    return { expression: node.expression, name: node.name.text };
  if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression))
    return { expression: node.expression, name: node.argumentExpression.text };
  return undefined;
}

function dynamicImport(node: ts.Node, specifier: string): boolean {
  node = unwrapExpression(node);
  if (!ts.isCallExpression(node) || node.expression.kind !== ts.SyntaxKind.ImportKeyword)
    return false;
  const argument = node.arguments[0];
  return (
    node.arguments.length === 1 &&
    argument !== undefined &&
    ts.isStringLiteralLike(argument) &&
    argument.text === specifier
  );
}

function effectPackage(node: ts.Node, imports: EffectImports): boolean {
  node = unwrapExpression(node);
  return (
    (ts.isIdentifier(node) && imports.packages.has(node.text)) || dynamicImport(node, 'effect')
  );
}

function effectNamespace(node: ts.Node, imports: EffectImports): boolean {
  node = unwrapExpression(node);
  if (ts.isIdentifier(node) && imports.namespaces.has(node.text)) return true;
  if (dynamicImport(node, 'effect/Effect')) return true;
  const access = member(node);
  return Boolean(access && access.name === 'Effect' && effectPackage(access.expression, imports));
}

function collectNamedEffectImports(
  specifier: string,
  bindings: ts.NamedImports,
  imports: EffectImports,
): void {
  for (const element of bindings.elements) {
    const name = (element.propertyName ?? element.name).text;
    if (specifier === 'effect' && name === 'Effect') imports.namespaces.add(element.name.text);
    if (specifier === 'effect/Effect' && Object.hasOwn(runners, name))
      imports.functions.add(element.name.text);
  }
}

function collectEffectImport(statement: ts.ImportDeclaration, imports: EffectImports): void {
  if (!ts.isStringLiteral(statement.moduleSpecifier)) return;
  const specifier = statement.moduleSpecifier.text;
  const bindings = statement.importClause?.namedBindings;
  if (!bindings) return;
  if (ts.isNamespaceImport(bindings)) {
    if (specifier === 'effect') imports.packages.add(bindings.name.text);
    if (specifier === 'effect/Effect') imports.namespaces.add(bindings.name.text);
    return;
  }
  collectNamedEffectImports(specifier, bindings, imports);
}

function runnerAccess(node: ts.Node, imports: EffectImports): boolean {
  const access = member(unwrapExpression(node));
  return Boolean(
    access && effectNamespace(access.expression, imports) && Object.hasOwn(runners, access.name),
  );
}

function collectNamedAlias(name: string, value: ts.Expression, imports: EffectImports): void {
  if (effectPackage(value, imports)) imports.packages.add(name);
  if (effectNamespace(value, imports)) imports.namespaces.add(name);
  const unwrapped = unwrapExpression(value);
  if (ts.isIdentifier(unwrapped) && imports.functions.has(unwrapped.text))
    imports.functions.add(name);
  if (runnerAccess(value, imports)) imports.functions.add(name);
}

function collectRunnerBinding(element: ts.BindingElement, imports: EffectImports): void {
  const name = propertyName(element.propertyName ?? element.name);
  if (name && Object.hasOwn(runners, name) && ts.isIdentifier(element.name))
    imports.functions.add(element.name.text);
}

function collectPackageBinding(element: ts.BindingElement, imports: EffectImports): void {
  if (propertyName(element.propertyName ?? element.name) !== 'Effect') return;
  if (ts.isIdentifier(element.name)) {
    imports.namespaces.add(element.name.text);
  } else if (ts.isObjectBindingPattern(element.name)) {
    for (const nested of element.name.elements) collectRunnerBinding(nested, imports);
  }
}

function collectBindingAliases(
  pattern: ts.ObjectBindingPattern,
  value: ts.Expression,
  imports: EffectImports,
): void {
  const namespace = effectNamespace(value, imports);
  const packageNamespace = effectPackage(value, imports);
  for (const element of pattern.elements) {
    if (namespace) collectRunnerBinding(element, imports);
    if (packageNamespace) collectPackageBinding(element, imports);
  }
}

function collectEffectAlias(node: ts.Node, imports: EffectImports): void {
  if (!ts.isVariableDeclaration(node) || !node.initializer) return;
  if (ts.isIdentifier(node.name)) collectNamedAlias(node.name.text, node.initializer, imports);
  else if (ts.isObjectBindingPattern(node.name))
    collectBindingAliases(node.name, node.initializer, imports);
}

function importedEffects(source: ts.SourceFile): EffectImports {
  const imports: EffectImports = {
    namespaces: new Set(),
    functions: new Set(),
    packages: new Set(),
  };
  for (const statement of source.statements)
    if (ts.isImportDeclaration(statement)) collectEffectImport(statement, imports);
  const visit = (node: ts.Node): void => {
    collectEffectAlias(node, imports);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return imports;
}

function executesEffect(node: ts.Node, imports: EffectImports): boolean {
  if (!ts.isCallExpression(node)) return false;
  const expression = node.expression;
  if (ts.isIdentifier(expression)) return imports.functions.has(expression.text);
  return runnerAccess(expression, imports);
}

function globalPlatform(node: ts.Node): boolean {
  return (
    ts.isPropertyAccessExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === 'globalThis' &&
    Boolean(platforms[node.name.text])
  );
}

function directPlatform(node: ts.Node): boolean {
  if (globalPlatform(node)) return true;
  if (!ts.isIdentifier(node) || !platforms[node.text]) return false;
  const parent = node.parent;
  if (ts.isCallExpression(parent) && parent.expression === node) return true;
  if (ts.isPropertyAccessExpression(parent) && parent.expression === node) return true;
  return ts.isNewExpression(parent) && parent.expression === node;
}

function directIoCall(node: ts.Node): boolean {
  return (
    ts.isCallExpression(node) &&
    (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(node.expression) && node.expression.text === 'require')) &&
    !!node.arguments[0] &&
    ts.isStringLiteralLike(node.arguments[0]) &&
    ioModules.test(node.arguments[0].text)
  );
}

function directIoImport(node: ts.Node): boolean {
  if (
    (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
    node.moduleSpecifier &&
    ts.isStringLiteralLike(node.moduleSpecifier)
  )
    return ioModules.test(node.moduleSpecifier.text);
  return directIoCall(node);
}

export function executionDiagnostics(
  root: string,
  files: string[],
  registry: Registry,
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  for (const file of files) {
    if (!packageFor(file, registry.packages, root)) continue;
    const module = moduleFor(file, registry.modules, root);
    const source = ts.createSourceFile(
      file,
      ts.sys.readFile(file) ?? '',
      ts.ScriptTarget.Latest,
      true,
    );
    const imports = importedEffects(source);
    const visit = (node: ts.Node): void => {
      let ruleId: string | undefined;
      if (!module?.effectExecution && executesEffect(node, imports)) ruleId = 'EFFECT-001';
      if (module?.pure && (directIoImport(node) || directPlatform(node))) ruleId = 'PURE-001';
      if (ruleId) {
        const position = source.getLineAndCharacterOfPosition(node.getStart(source));
        diagnostics.push({
          ruleId,
          path: path.relative(root, file).split(path.sep).join('/'),
          line: position.line + 1,
          column: position.character + 1,
          message:
            ruleId === 'EFFECT-001'
              ? 'Effect execution requires a registered execution boundary.'
              : 'Pure modules may not directly access I/O or external platform APIs.',
        });
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return diagnostics;
}
