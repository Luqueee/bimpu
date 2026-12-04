import type { JsonValue, PortableHttpContract, PortableHttpOperation } from '@bimpu/contracts';
import { bundleSchemas } from '../../schemas/json-schema';
import { operationTypes } from './operation-file';
import { decodeContract } from './portable';

export interface GeneratedProjectClients {
  readonly manifest: string;
  readonly declarations: string;
}

interface Bundle {
  readonly schema: { readonly $defs: Readonly<Record<string, JsonValue>> };
  readonly names: ReadonlyMap<string, string>;
}

function schemaName(bundle: Bundle, id: string): string {
  const name = bundle.names.get(id);
  if (name === undefined) throw new Error(`Unknown schema: ${id}`);
  return name;
}

/** Emite solo cabeceras confirmadas y rechaza parámetros que el cliente de proyecto no transporta. */
function manifestOperation(operation: PortableHttpOperation, bundle: Bundle) {
  if (
    operation.method !== 'POST' ||
    operation.parameters.some((parameter) => parameter.in !== 'header') ||
    !/^\/(?:[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\/?)?$/.test(operation.path)
  )
    throw new Error(`Unsupported project client operation: ${operation.id}`);
  return {
    id: operation.id,
    method: operation.method,
    path: operation.path,
    ...(operation.requestBody && {
      body: {
        required: operation.requestBody.required,
        schema: schemaName(bundle, operation.requestBody.schema),
      },
    }),
    ...(operation.parameters.length > 0 && {
      headers: operation.parameters.map((parameter) => ({
        name: parameter.name,
        required: parameter.required,
        schema: schemaName(bundle, parameter.schema),
      })),
    }),
    responses: operation.responses
      .toSorted((a, b) => a.status - b.status)
      .map((response) => ({
        status: response.status,
        ...(response.schema !== undefined && { schema: schemaName(bundle, response.schema) }),
      })),
  };
}

/** Conserva la obligatoriedad conjunta del cuerpo y de las cabeceras en la firma pública. */
function operationDeclaration(operation: PortableHttpOperation, scope: string): string {
  const body = operation.requestBody;
  const headers = operation.parameters.filter((parameter) => parameter.in === 'header');
  const headersRequired = headers.some((parameter) => parameter.required);
  const fields = [
    ...(body ? [`body${body.required ? '' : '?'}: ${scope}.GeneratedTypes['body']`] : []),
    ...(headers.length
      ? [`headers${headersRequired ? '' : '?'}: ${scope}.GeneratedTypes['headers']`]
      : []),
  ];
  const input = fields.length
    ? `input${body?.required || headersRequired ? '' : '?'}: { ${fields.join('; ')} }`
    : 'input?: undefined';
  const results = operation.responses
    .toSorted((a, b) => a.status - b.status)
    .map((response) => {
      const data =
        response.schema === undefined
          ? 'undefined'
          : `${scope}.GeneratedTypes['r${response.status}']`;
      return `{ status: ${response.status}; ok: ${response.status >= 200 && response.status < 300}; data: ${data}; body: string | undefined; response: Response }`;
    });
  return `/** ${operation.method} ${operation.path}. Declared statuses resolve; unexpected statuses and invalid payloads reject. */\nreadonly ${JSON.stringify(operation.id)}: (${input}, signal?: AbortSignal) => Promise<${results.join(' | ')}>;`;
}

async function serviceClients(contract: PortableHttpContract, serviceIndex: number) {
  const decoded = decodeContract(contract, true);
  const schemas = decoded.schemas.toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const operations = decoded.operations.toSorted((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );
  const bundle = bundleSchemas(schemas);
  const manifest = {
    definitions: bundle.schema.$defs,
    operations: operations.map((item) => manifestOperation(item, bundle)),
  };
  const scopes: string[] = [];
  const declarations: string[] = [];
  for (const [index, operation] of operations.entries()) {
    const scope = `BimpuService${serviceIndex}Operation${index}`;
    scopes.push(
      `declare namespace ${scope} {\n${await operationTypes(operation, bundle.names, bundle.schema.$defs)}\n}`,
    );
    declarations.push(operationDeclaration(operation, scope));
  }
  return { manifest, scopes, declaration: `{ ${declarations.join('\n')} }` };
}

/** Generate a project manifest and Vitest declaration from the same confirmed HTTP contracts. */
export async function generateProjectClients(
  project: string,
  contracts: Readonly<Record<string, PortableHttpContract>>,
): Promise<GeneratedProjectClients> {
  const services: [string, unknown][] = [];
  const scopes: string[] = [];
  const declarations: string[] = [];
  const entries = Object.entries(contracts).toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  for (const [index, [name, contract]] of entries.entries()) {
    const service = await serviceClients(contract, index);
    services.push([name, service.manifest]);
    scopes.push(...service.scopes);
    declarations.push(`readonly ${JSON.stringify(name)}: ${service.declaration};`);
  }
  return {
    manifest: JSON.stringify(
      { version: 1, project, services: Object.fromEntries(services) },
      null,
      2,
    ),
    declarations: `export {};\n${scopes.join('\n')}\ndeclare module 'bimpu/vitest' {\n  interface BimpuProjects { readonly ${JSON.stringify(project)}: { ${declarations.join('\n')} } }\n}\n`,
  };
}
