import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

export type ScaffoldKind = 'package' | 'adapter' | 'feature';
export type ScaffoldRequest = {
  readonly kind: ScaffoldKind;
  readonly name: string;
  readonly packageName?: string;
  readonly entry?: string;
  readonly implementation?: string;
  readonly test?: string;
};
export type ScaffoldPlan = {
  readonly boundary: object;
  readonly files: Readonly<Record<string, string>>;
};

type Registry = { readonly packages: readonly { readonly name: string; readonly path: string }[] };

const validName = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

function isRegistry(value: unknown): value is Registry {
  if (typeof value !== 'object' || value === null || !('packages' in value)) return false;
  if (!Array.isArray(value.packages)) return false;
  return value.packages.every(
    (item: unknown) =>
      typeof item === 'object' &&
      item !== null &&
      'name' in item &&
      typeof item.name === 'string' &&
      'path' in item &&
      typeof item.path === 'string',
  );
}

function featureFiles(
  base: string,
  name: string,
  request: ScaffoldRequest,
): Record<string, string> {
  if (!request.entry || !request.implementation || !request.test) return {};
  return {
    [`${base}/src/${name}/index.ts`]: request.entry,
    [`${base}/src/${name}/model.ts`]: request.implementation,
    [`${base}/test/${name}.test.ts`]: request.test,
  };
}

function packageFiles(
  base: string,
  name: string,
  request: ScaffoldRequest,
): Record<string, string> {
  const packageName = `@bimpu/${name}`;
  const configPath = base.startsWith('packages/adapters/')
    ? '../../../tsconfig.base.json'
    : '../../tsconfig.base.json';
  return {
    [`${base}/package.json`]: `${JSON.stringify({ name: packageName, version: '0.0.0', files: ['dist'], type: 'module', types: './dist/index.d.ts', exports: { '.': { types: './dist/index.d.ts', import: './dist/index.js' } } }, null, 2)}\n`,
    [`${base}/tsconfig.json`]: `${JSON.stringify({ extends: configPath, compilerOptions: { composite: true, rootDir: 'src', outDir: 'dist' }, include: ['src/**/*.ts'] }, null, 2)}\n`,
    [`${base}/README.md`]: `# ${packageName}\n\nMaintainer approval is required before registering this package or publishing its API.\n`,
    ...(request.entry && request.implementation && request.test
      ? {
          [`${base}/src/index.ts`]: request.entry,
          [`${base}/src/model.ts`]: request.implementation,
          [`${base}/test/${name}.test.ts`]: request.test,
        }
      : {}),
  };
}

function planPackage(root: string, request: ScaffoldRequest, registry: Registry): ScaffoldPlan {
  if (request.packageName !== undefined) throw new Error('--package is only valid for features');
  const base =
    request.kind === 'adapter' ? `packages/adapters/${request.name}` : `packages/${request.name}`;
  if (existsSync(join(root, base))) throw new Error(`Target already exists: ${base}`);
  if (registry.packages.some((item) => item.name === `@bimpu/${request.name}`))
    throw new Error(`Package is already registered: @bimpu/${request.name}`);
  return {
    boundary: {
      kind: request.kind,
      name: `@bimpu/${request.name}`,
      path: base,
      dependencies: [],
      entryPoints: [`${base}/src/index.ts`],
      modules: [
        {
          id: `@bimpu/${request.name}/${request.name}`,
          package: `@bimpu/${request.name}`,
          path: `${base}/src`,
          entryPoints: [`${base}/src/index.ts`],
          allowedModules: [],
        },
      ],
      allowedModules: [],
      approval: 'pending',
    },
    files: packageFiles(base, request.name, request),
  };
}

function planFeature(root: string, request: ScaffoldRequest, registry: Registry): ScaffoldPlan {
  if (!request.packageName) throw new Error('--package is required for features');
  const owner = registry.packages.find((item) => item.name === request.packageName);
  if (!owner) throw new Error(`Package is not registered: ${request.packageName}`);
  const base = resolve(root, owner.path);
  const rel = relative(resolve(root, 'packages'), base);
  if (
    !rel ||
    rel.startsWith('..') ||
    resolve(base, 'src', request.name) !== join(base, 'src', request.name)
  )
    throw new Error('Invalid registered package path');
  const source = `${owner.path}/src/${request.name}`;
  if (existsSync(join(root, source))) throw new Error(`Target already exists: ${source}`);
  return {
    boundary: {
      kind: 'feature',
      id: `${owner.name}/${request.name}`,
      package: owner.name,
      path: source,
      entryPoints: [`${source}/index.ts`],
      allowedModules: [],
      approval: 'pending',
    },
    files: featureFiles(owner.path, request.name, request),
  };
}

export function planScaffold(root: string, request: ScaffoldRequest): ScaffoldPlan {
  if (!validName.test(request.name))
    throw new Error('Name must be lowercase kebab-case and start with a letter');
  if (!(request.kind === 'package' || request.kind === 'adapter' || request.kind === 'feature'))
    throw new Error('Unknown scaffold kind');
  const supplied = [request.entry, request.implementation, request.test];
  if (supplied.some((value) => value !== undefined) && supplied.some((value) => !value?.trim()))
    throw new Error('Entry, implementation and test must all contain source');
  const registry: unknown = JSON.parse(
    readFileSync(join(root, 'tooling/policies/registry.json'), 'utf8'),
  );
  if (!isRegistry(registry)) throw new Error('Invalid package registry');
  return request.kind === 'feature'
    ? planFeature(root, request, registry)
    : planPackage(root, request, registry);
}

export function writeScaffold(root: string, plan: ScaffoldPlan): void {
  if (!Object.keys(plan.files).some((path) => path.includes('/test/') && path.endsWith('.test.ts')))
    throw new Error('Cannot write a proposal without supplied entry, implementation and test');
  for (const path of Object.keys(plan.files)) {
    if (existsSync(join(root, path))) throw new Error(`Target already exists: ${path}`);
  }
  for (const [path, content] of Object.entries(plan.files)) {
    const target = join(root, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content, { flag: 'wx' });
  }
}
