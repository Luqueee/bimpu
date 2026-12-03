import path from 'node:path';
import ts from 'typescript';
import type { Diagnostic, Registry } from '../registry/model';
import { configuredOptions } from '../dependencies/compiler-options';

const effectModule = (name: string): boolean => name === 'effect' || name.startsWith('effect/');
type Target = { file: string; name: string };
type Bindings = { effect: Set<string>; local: Map<string, Target> };

function effectImportType(node: ts.Node): boolean {
  return (
    ts.isImportTypeNode(node) &&
    ts.isLiteralTypeNode(node.argument) &&
    ts.isStringLiteralLike(node.argument.literal) &&
    effectModule(node.argument.literal.text)
  );
}

function isPropertyName(node: ts.Identifier): boolean {
  const parent = node.parent;
  return (
    (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
    (ts.isPropertySignature(parent) && parent.name === node) ||
    (ts.isPropertyDeclaration(parent) && parent.name === node)
  );
}

function effectReference(node: ts.Node, imports: Set<string>): boolean {
  if (effectImportType(node)) return true;
  if (ts.isIdentifier(node) && imports.has(node.text)) return !isPropertyName(node);
  if (ts.isBlock(node)) return false;
  if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
    return (
      node.parameters.some((parameter) => effectReference(parameter, imports)) ||
      Boolean(node.type && effectReference(node.type, imports))
    );
  }
  return ts.forEachChild(node, (child) => effectReference(child, imports)) ?? false;
}

function declarationNames(statement: ts.Statement): string[] {
  if (ts.isVariableStatement(statement)) {
    return statement.declarationList.declarations.flatMap((declaration) =>
      ts.isIdentifier(declaration.name) ? [declaration.name.text] : [],
    );
  }
  if (
    ts.isFunctionDeclaration(statement) ||
    ts.isClassDeclaration(statement) ||
    ts.isInterfaceDeclaration(statement) ||
    ts.isTypeAliasDeclaration(statement) ||
    ts.isEnumDeclaration(statement) ||
    ts.isModuleDeclaration(statement)
  ) {
    return statement.name && ts.isIdentifier(statement.name) ? [statement.name.text] : [];
  }
  return [];
}

class PublicEffectChecker {
  private readonly options: ts.CompilerOptions;
  private readonly sources = new Map<string, ts.SourceFile | undefined>();
  private readonly visited = new Set<string>();
  readonly diagnostics: Diagnostic[] = [];

  constructor(private readonly root: string) {
    this.options = configuredOptions(root, []);
  }

  private sourceAt(file: string): ts.SourceFile | undefined {
    if (!this.sources.has(file)) {
      const text = ts.sys.readFile(file);
      this.sources.set(
        file,
        text === undefined
          ? undefined
          : ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true),
      );
    }
    return this.sources.get(file);
  }

  private resolve(file: string, name: string): string | undefined {
    return name.startsWith('.')
      ? ts.resolveModuleName(name, file, this.options, ts.sys).resolvedModule?.resolvedFileName
      : undefined;
  }

  private report(source: ts.SourceFile, node: ts.Node): void {
    const position = source.getLineAndCharacterOfPosition(node.getStart(source));
    this.diagnostics.push({
      ruleId: 'EFFECT-002',
      path: path.relative(this.root, source.fileName).split(path.sep).join('/'),
      line: position.line + 1,
      column: position.character + 1,
      message:
        'Public package APIs must not expose Effect runtime or types; expose a framework-neutral value or Promise and keep Effect internal.',
    });
  }

  private collectEffectBindings(clause: ts.ImportClause | undefined, bindings: Bindings): void {
    if (clause?.name) bindings.effect.add(clause.name.text);
    const named = clause?.namedBindings;
    if (!named) return;
    if (ts.isNamespaceImport(named)) bindings.effect.add(named.name.text);
    else for (const element of named.elements) bindings.effect.add(element.name.text);
  }

  private collectLocalBindings(
    statement: ts.ImportDeclaration,
    file: string,
    bindings: Bindings,
  ): void {
    if (!ts.isStringLiteralLike(statement.moduleSpecifier)) return;
    const target = this.resolve(file, statement.moduleSpecifier.text);
    const named = statement.importClause?.namedBindings;
    if (!target || !named || !ts.isNamedImports(named)) return;
    for (const element of named.elements) {
      bindings.local.set(element.name.text, {
        file: target,
        name: (element.propertyName ?? element.name).text,
      });
    }
  }

  private bindings(source: ts.SourceFile): Bindings {
    const bindings: Bindings = { effect: new Set(), local: new Map() };
    for (const statement of source.statements) {
      if (!ts.isImportDeclaration(statement) || !ts.isStringLiteralLike(statement.moduleSpecifier))
        continue;
      if (effectModule(statement.moduleSpecifier.text))
        this.collectEffectBindings(statement.importClause, bindings);
      else this.collectLocalBindings(statement, source.fileName, bindings);
    }
    return bindings;
  }

  private exportElement(
    source: ts.SourceFile,
    element: ts.ExportSpecifier,
    specifier: string | undefined,
    bindings: Bindings,
  ): void {
    const original = (element.propertyName ?? element.name).text;
    if ((specifier && effectModule(specifier)) || (!specifier && bindings.effect.has(original))) {
      this.report(source, element);
      return;
    }
    const imported = !specifier && bindings.local.get(original);
    if (imported) {
      this.visit(imported.file, imported.name);
      return;
    }
    const target = specifier ? this.resolve(source.fileName, specifier) : source.fileName;
    if (target) this.visit(target, original);
  }

  private exportNamespace(
    source: ts.SourceFile,
    statement: ts.ExportDeclaration,
    specifier: string,
    wanted: string | undefined,
  ): void {
    const clause = statement.exportClause;
    if (clause && ts.isNamespaceExport(clause) && wanted && clause.name.text !== wanted) return;
    if (effectModule(specifier)) {
      this.report(source, statement);
      return;
    }
    const target = this.resolve(source.fileName, specifier);
    if (target) this.visit(target, clause ? undefined : wanted);
  }

  private exportDeclaration(
    source: ts.SourceFile,
    statement: ts.ExportDeclaration,
    wanted: string | undefined,
    bindings: Bindings,
  ): void {
    const specifier =
      statement.moduleSpecifier && ts.isStringLiteralLike(statement.moduleSpecifier)
        ? statement.moduleSpecifier.text
        : undefined;
    const clause = statement.exportClause;
    if (clause && ts.isNamedExports(clause)) {
      for (const element of clause.elements) {
        if (!wanted || element.name.text === wanted)
          this.exportElement(source, element, specifier, bindings);
      }
      return;
    }
    if (specifier) this.exportNamespace(source, statement, specifier, wanted);
  }

  private statement(
    source: ts.SourceFile,
    statement: ts.Statement,
    wanted: string | undefined,
    bindings: Bindings,
  ): void {
    if (ts.isExportDeclaration(statement)) {
      this.exportDeclaration(source, statement, wanted, bindings);
      return;
    }
    const exported =
      ts.canHaveModifiers(statement) &&
      ts.getModifiers(statement)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);
    if (!(wanted ? declarationNames(statement).includes(wanted) : exported)) return;
    if (effectReference(statement, bindings.effect)) this.report(source, statement);
  }

  visit(file: string, wanted?: string): void {
    const key = `${file}\0${wanted ?? '*'}`;
    if (this.visited.has(key)) return;
    this.visited.add(key);
    const source = this.sourceAt(file);
    if (!source) return;
    const bindings = this.bindings(source);
    for (const statement of source.statements) this.statement(source, statement, wanted, bindings);
  }
}

/** Inspect explicitly exported declarations and relative re-exports, not inferred types. */
export function publicEffectDiagnostics(root: string, registry: Registry): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  for (const pkg of registry.packages) {
    for (const entry of pkg.entryPoints) {
      const checker = new PublicEffectChecker(root);
      checker.visit(path.resolve(root, entry));
      diagnostics.push(...checker.diagnostics);
    }
  }
  return diagnostics;
}
