import type { JsonValue, PortableHttpContract, PortableHttpOperation } from '@luqu/contracts';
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

/** Emit the validated parameter locations in the project manifest. */
function manifestOperation(operation: PortableHttpOperation, bundle: Bundle) {
  const params = operation.parameters.filter((parameter) => parameter.in === 'path');
  const query = operation.parameters.filter((parameter) => parameter.in === 'query');
  const headers = operation.parameters.filter((parameter) => parameter.in === 'header');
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
    ...(params.length > 0 && {
      params: params.map((parameter) => ({
        name: parameter.name,
        schema: schemaName(bundle, parameter.schema),
      })),
    }),
    ...(query.length > 0 && {
      query: query.map((parameter) => ({
        name: parameter.name,
        required: parameter.required,
        schema: schemaName(bundle, parameter.schema),
      })),
    }),
    ...(headers.length > 0 && {
      headers: headers.map((parameter) => ({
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

function locationField(
  operation: PortableHttpOperation,
  scope: string,
  location: 'path' | 'query' | 'header',
) {
  const parameters = operation.parameters.filter((parameter) => parameter.in === location);
  if (!parameters.length) return undefined;
  const key = location === 'header' ? 'headers' : location;
  const required = parameters.some((parameter) => parameter.required);
  return { required, field: `${key}${required ? '' : '?'}: ${scope}.GeneratedTypes['${key}']` };
}

function operationInput(operation: PortableHttpOperation, scope: string): string {
  const path = locationField(operation, scope, 'path');
  const query = locationField(operation, scope, 'query');
  const headers = locationField(operation, scope, 'header');
  const body = operation.requestBody;
  const bodyField = body && {
    required: body.required,
    field: `body${body.required ? '' : '?'}: ${scope}.GeneratedTypes['body']`,
  };
  const fields = [path, query, bodyField, headers].filter((field) => field !== undefined);
  if (!fields.length) return 'input?: undefined';
  const required = fields.some((field) => field.required);
  return `input${required ? '' : '?'}: { ${fields.map((field) => field.field).join('; ')} }`;
}

function responseUnion(operation: PortableHttpOperation, scope: string): string {
  return operation.responses
    .toSorted((a, b) => a.status - b.status)
    .map((response) => {
      const data =
        response.schema === undefined
          ? 'undefined'
          : `${scope}.GeneratedTypes['r${response.status}']`;
      return `{ status: ${response.status}; ok: ${response.status >= 200 && response.status < 300}; data: ${data}; body: string | undefined; response: Response }`;
    })
    .join(' | ');
}

function operationDeclaration(operation: PortableHttpOperation, scope: string): string {
  return `/** ${operation.method} ${operation.path}. Declared statuses resolve; unexpected statuses and invalid payloads reject. */\nreadonly ${JSON.stringify(operation.id)}: (${operationInput(operation, scope)}, signal?: AbortSignal) => Promise<${responseUnion(operation, scope)}>;`;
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
    const scope = `LuquService${serviceIndex}Operation${index}`;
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
    declarations: `export {};\n${scopes.join('\n')}\ndeclare module 'luqu/vitest' {\n  interface LuquProjects { readonly ${JSON.stringify(project)}: { ${declarations.join('\n')} } }\n}\n`,
  };
}
