import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readObject(file: string): Record<string, unknown> {
  const value: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (!isObject(value)) throw new Error(`Expected an object in ${file}`);
  return value;
}

function workspacePaths(root: string): string[] {
  const value = readObject(resolve(root, 'package.json')).workspaces;
  if (!Array.isArray(value) || !value.every((item: unknown) => typeof item === 'string'))
    throw new Error('Expected a list of workspace paths');
  return value;
}

export interface ApiReport {
  baseline: string;
  content: string;
}

function declarationFiles(packageRoot: string, entry: string): Map<string, string> {
  const files = new Map<string, string>();
  function visit(file: string): void {
    const name = relative(packageRoot, file).split(sep).join('/');
    if (name.startsWith('../') || isAbsolute(name) || !name.endsWith('.d.ts'))
      throw new Error(`Declaration outside package or not a .d.ts: ${file}`);
    if (files.has(name)) return;
    const text = readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
    files.set(name, text);
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    function inspect(node: ts.Node): void {
      let specifier: ts.Node | undefined;
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
        specifier = node.moduleSpecifier;
      if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument))
        specifier = node.argument.literal;
      if (specifier && ts.isStringLiteral(specifier) && specifier.text.startsWith('.')) {
        const target = resolve(dirname(file), specifier.text);
        const declaration = target.endsWith('.js')
          ? `${target.slice(0, -3)}.d.ts`
          : `${target}.d.ts`;
        visit(declaration);
      }
      ts.forEachChild(node, inspect);
    }
    inspect(source);
  }
  visit(resolve(packageRoot, entry));
  return files;
}

function entryReport(
  workspacePath: string,
  packageRoot: string,
  name: string,
  [entry, conditions]: [string, unknown],
): ApiReport {
  if (
    !(entry === '.' || /^\.\/[a-zA-Z0-9/_-]+$/.test(entry)) ||
    !isObject(conditions) ||
    typeof conditions.types !== 'string'
  )
    throw new Error(`Unsupported public entry ${name}:${entry}`);
  const files = declarationFiles(packageRoot, conditions.types);
  const sections = [...files.entries()]
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([file, text]) => {
      const body = text.trimEnd();
      // Markdown needs a fence longer than any run of backticks inside it (TSDoc examples have some).
      const fence = '`'.repeat(
        Math.max(3, ...[...body.matchAll(/`+/g)].map(([run]) => run.length + 1)),
      );
      return `## ${file}\n\n${fence}text\n${body}\n${fence}\n`;
    });
  const filename = entry === '.' ? 'index' : entry.slice(2).replaceAll('/', '--');
  return {
    baseline: `${workspacePath}/etc/${filename}.api.md`,
    content: `# Public API: ${name}${entry === '.' ? '' : entry.slice(1)}\n\n<!-- Changes require maintainer review. -->\n\n${sections.join('\n')}`,
  };
}

function packageReports(root: string, workspacePath: string): ApiReport[] {
  if (workspacePath.includes('*'))
    throw new Error(`Unsupported workspace pattern: ${workspacePath}`);
  const packageRoot = resolve(root, workspacePath);
  const manifest = readObject(resolve(packageRoot, 'package.json'));
  if (typeof manifest.name !== 'string' || !isObject(manifest.exports))
    throw new Error(`Missing public exports in ${workspacePath}`);
  if (Object.keys(manifest.exports).length === 0)
    throw new Error(`No public exports in ${workspacePath}`);
  const name = manifest.name;
  return Object.entries(manifest.exports)
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map((entry) => entryReport(workspacePath, packageRoot, name, entry));
}

export function apiReports(root: string): ApiReport[] {
  const reports = workspacePaths(root).flatMap((workspacePath) =>
    packageReports(root, workspacePath),
  );
  if (new Set(reports.map((report) => report.baseline)).size !== reports.length)
    throw new Error('Public entries map to the same API baseline');
  return reports;
}

export function apiDrift(root: string, reports: ApiReport[]): string[] {
  const expected = new Set(reports.map((report) => report.baseline));
  const errors = reports.flatMap((report) => {
    const path = resolve(root, report.baseline);
    return !existsSync(path)
      ? [`Missing API baseline: ${report.baseline}`]
      : readFileSync(path, 'utf8') !== report.content
        ? [`API report drift: ${report.baseline}`]
        : [];
  });
  const directories = new Set(reports.map((report) => dirname(report.baseline)));
  for (const directory of directories) {
    const path = resolve(root, directory);
    if (!existsSync(path)) continue;
    for (const entry of readdirSync(path)) {
      const baseline = `${directory}/${entry}`;
      if (entry.endsWith('.api.md') && !expected.has(baseline))
        errors.push(`Obsolete API baseline: ${baseline}`);
    }
  }
  return errors;
}
