import { readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import type { Diagnostic, ModuleRecord, PackageRecord, Registry } from './model';
import { configuredOptions } from './dependencies/compiler-options';
import { imports } from './dependencies/imports';
import { declaresDependency } from './dependencies/manifest';

export type GraphResult = { edges: Map<string, Set<string>>; diagnostics: Diagnostic[] };
const relative = (root: string, file: string): string =>
  path.relative(root, file).split(path.sep).join('/');

function moduleFor(file: string, modules: ModuleRecord[], root: string): ModuleRecord | undefined {
  return modules
    .filter((item) => file.startsWith(`${path.resolve(root, item.path)}${path.sep}`))
    .toSorted((a, b) => b.path.length - a.path.length)[0];
}
function packageFor(
  file: string,
  packages: PackageRecord[],
  root: string,
): PackageRecord | undefined {
  return packages
    .filter((item) => file.startsWith(`${path.resolve(root, item.path)}${path.sep}`))
    .toSorted((a, b) => b.path.length - a.path.length)[0];
}
function packageName(specifier: string): string {
  return specifier.startsWith('@')
    ? specifier.split('/').slice(0, 2).join('/')
    : (specifier.split('/')[0] ?? specifier);
}
function isTestPath(file: string): boolean {
  return file
    .split(path.sep)
    .some((part) =>
      ['test', 'tests', 'typetest', 'fixture', 'fixtures', 'examples'].includes(part),
    );
}

type EdgeContext = {
  root: string;
  registry: Registry;
  options: ts.CompilerOptions;
  diagnostics: Diagnostic[];
};
type EdgeTarget = { file: string; target: string; specifier: string };
function checkModuleEdge(edge: EdgeTarget, context: EdgeContext): void {
  const { file, target, specifier } = edge;
  const { root, registry, diagnostics } = context;
  const sourceModule = moduleFor(file, registry.modules, root);
  const targetModule = moduleFor(target, registry.modules, root);
  if (!targetModule || !sourceModule) return;
  const isEntry = targetModule.entryPoints.some((entry) => path.resolve(root, entry) === target);
  if (targetModule.id === sourceModule.id) {
    if (isEntry)
      diagnostics.push({
        ruleId: 'MODULE-002',
        path: relative(root, file),
        actual: specifier,
        message: 'A module may not import its own entry point.',
      });
    return;
  }
  if (!sourceModule.allowedModules.includes(targetModule.id))
    diagnostics.push({
      ruleId: 'MODULE-001',
      path: relative(root, file),
      actual: specifier,
      message: `Module ${sourceModule.id} cannot depend on ${targetModule.id}.`,
    });
  if (
    packageFor(file, registry.packages, root) === packageFor(target, registry.packages, root) &&
    !isEntry
  )
    diagnostics.push({
      ruleId: 'MODULE-002',
      path: relative(root, file),
      actual: specifier,
      message: 'Cross-module imports must use a registered entry point.',
    });
}
function checkPackageEdge(edge: EdgeTarget, context: EdgeContext): void {
  const { file, target, specifier } = edge;
  const { root, registry, diagnostics } = context;
  const sourcePackage = packageFor(file, registry.packages, root);
  const targetPackage = packageFor(target, registry.packages, root);
  if (
    targetPackage &&
    sourcePackage &&
    targetPackage.name !== sourcePackage.name &&
    !sourcePackage.dependencies.includes(targetPackage.name)
  )
    diagnostics.push({
      ruleId: 'DEPS-005',
      path: relative(root, file),
      actual: specifier,
      message: `Workspace package ${targetPackage.name} is not an allowed dependency of ${sourcePackage.name}.`,
    });
  if (targetPackage && targetPackage !== sourcePackage && specifier !== targetPackage.name)
    diagnostics.push({
      ruleId: 'MODULE-006',
      path: relative(root, file),
      actual: specifier,
      message: 'Cross-workspace imports must use a registered public package name.',
    });
  if (targetPackage && !moduleFor(target, registry.modules, root))
    diagnostics.push({
      ruleId: 'REGISTRY-001',
      path: relative(root, target),
      message: 'Resolved workspace source is not owned by a registered module.',
    });
}
function checkExternal(file: string, specifier: string, context: EdgeContext): void {
  if (specifier.startsWith('.') || specifier.startsWith('#')) return;
  if (!context.registry.externalDependencies.includes(packageName(specifier)))
    context.diagnostics.push({
      ruleId: 'DEPS-004',
      path: relative(context.root, file),
      actual: specifier,
      message: 'External dependency is absent from the policy registry.',
    });
  const owner = packageFor(file, context.registry.packages, context.root);
  if (!owner || declaresDependency(context.root, owner, packageName(specifier))) return;
  context.diagnostics.push({
    ruleId: 'DEPS-005',
    path: relative(context.root, file),
    actual: specifier,
    message: 'Production external imports must be declared in package dependencies.',
  });
}
function isSourceTarget(target: string, registry: Registry, root: string): boolean {
  if (moduleFor(target, registry.modules, root)) return true;
  return (registry.toolingRoots ?? []).some((source) =>
    target.startsWith(`${path.resolve(root, source)}${path.sep}`),
  );
}

function checkForbiddenTarget(file: string, target: string, context: EdgeContext): void {
  const { root, registry, diagnostics } = context;
  if (isTestPath(target))
    diagnostics.push({
      ruleId: 'MODULE-003',
      path: relative(root, file),
      actual: relative(root, target),
      message: 'Production source may not import test code, fixtures, or examples.',
    });
  if (
    packageFor(file, registry.packages, root) &&
    (registry.toolingRoots ?? []).some((source) =>
      target.startsWith(`${path.resolve(root, source)}${path.sep}`),
    )
  )
    diagnostics.push({
      ruleId: 'MODULE-003',
      path: relative(root, file),
      actual: relative(root, target),
      message: 'Production packages may not import tooling source.',
    });
}
function checkUnauthorizedTarget(
  edge: EdgeTarget,
  context: EdgeContext,
  external: boolean | undefined,
): void {
  const { file, target, specifier } = edge;
  const { root, registry, diagnostics } = context;
  if (
    !external &&
    !path.relative(root, target).startsWith(`..${path.sep}`) &&
    /\.[cm]?tsx?$/.test(target) &&
    !(path.extname(specifier) && target.endsWith(`.d${path.extname(specifier)}.ts`)) &&
    !isSourceTarget(target, registry, root)
  )
    diagnostics.push({
      ruleId: 'STRUCT-007',
      path: relative(root, file),
      actual: relative(root, target),
      message: 'Resolved TypeScript import must live under an authorized source root.',
    });
}
function inspectEdge(
  file: string,
  specifier: string,
  edges: Set<string>,
  context: EdgeContext,
): void {
  const { root, registry, options, diagnostics } = context;
  if (specifier.startsWith('node:')) return;
  const workspace = registry.packages.find((item) => item.name === specifier);
  const registeredEntry = workspace?.entryPoints[0];
  const resolved = ts.resolveModuleName(specifier, file, options, ts.sys).resolvedModule;
  const targetName = registeredEntry
    ? path.resolve(root, registeredEntry)
    : resolved?.resolvedFileName;
  if (!targetName) {
    checkExternal(file, specifier, context);
    diagnostics.push({
      ruleId: 'DEPS-002',
      path: relative(root, file),
      actual: specifier,
      message: 'Import cannot be resolved with the repository TypeScript configuration.',
    });
    return;
  }
  const target = path.resolve(targetName);
  const edge = { file, target, specifier };
  checkUnauthorizedTarget(edge, context, resolved?.isExternalLibraryImport);
  checkForbiddenTarget(file, target, context);
  checkModuleEdge(edge, context);
  checkPackageEdge(edge, context);
  if (!packageFor(target, registry.packages, root)) checkExternal(file, specifier, context);
  if (isSourceTarget(target, registry, root)) edges.add(target);
}

export function resolveGraph(root: string, files: string[], registry: Registry): GraphResult {
  const diagnostics: Diagnostic[] = [];
  const edges = new Map<string, Set<string>>();
  const options = configuredOptions(root, diagnostics);
  for (const file of files) {
    if (
      !moduleFor(file, registry.modules, root) &&
      !(registry.toolingRoots ?? []).some((source) =>
        file.startsWith(`${path.resolve(root, source)}${path.sep}`),
      )
    )
      diagnostics.push({
        ruleId: 'REGISTRY-001',
        path: relative(root, file),
        message: 'Production source is not owned by a registered module.',
      });
    const source = ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
    );
    const dependencies = new Set<string>();
    edges.set(file, dependencies);
    for (const specifier of imports(source, root, diagnostics))
      inspectEdge(file, specifier, dependencies, { root, registry, options, diagnostics });
  }
  return { edges, diagnostics };
}
