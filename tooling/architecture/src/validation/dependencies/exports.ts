import path from 'node:path';
import ts from 'typescript';
import type { Diagnostic } from '../registry/model';

const messages = {
  'EXPORT-001': 'Wildcard and namespace re-exports require a reviewed exception.',
  'EXPORT-002': 'Default exports are forbidden in library source.',
  'EXPORT-003': 'Barrels may contain only explicit re-exports from a source module.',
};
function diagnostic(
  root: string,
  source: ts.SourceFile,
  statement: ts.Statement,
  ruleId: keyof typeof messages,
): Diagnostic {
  return {
    ruleId,
    path: path.relative(root, source.fileName).split(path.sep).join('/'),
    line: source.getLineAndCharacterOfPosition(statement.getStart(source)).line + 1,
    message: messages[ruleId],
  };
}
function nonBarrelDiagnostics(
  statement: ts.Statement,
  source: ts.SourceFile,
  root: string,
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  if (
    ts.isExportAssignment(statement) ||
    (ts.canHaveModifiers(statement) &&
      ts
        .getModifiers(statement)
        ?.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword))
  )
    diagnostics.push(diagnostic(root, source, statement, 'EXPORT-002'));
  if (
    ts.isExportDeclaration(statement) &&
    (!statement.exportClause || ts.isNamespaceExport(statement.exportClause))
  )
    diagnostics.push(diagnostic(root, source, statement, 'EXPORT-001'));
  return diagnostics;
}
function barrelStatement(
  statement: ts.Statement,
  source: ts.SourceFile,
  root: string,
): Diagnostic[] {
  if (
    !ts.isExportDeclaration(statement) ||
    !statement.moduleSpecifier ||
    !ts.isStringLiteralLike(statement.moduleSpecifier)
  )
    return [diagnostic(root, source, statement, 'EXPORT-003')];
  if (!statement.exportClause || ts.isNamespaceExport(statement.exportClause))
    return [diagnostic(root, source, statement, 'EXPORT-001')];
  if (statement.exportClause.elements.some((element) => element.name.text === 'default'))
    return [diagnostic(root, source, statement, 'EXPORT-002')];
  return [];
}
export function barrelDiagnostics(source: ts.SourceFile, root: string): Diagnostic[] {
  return source.statements.flatMap((statement) =>
    path.basename(source.fileName) === 'index.ts'
      ? barrelStatement(statement, source, root)
      : nonBarrelDiagnostics(statement, source, root),
  );
}
