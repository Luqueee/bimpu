import { Schema } from 'effect';
import type { PortableHttpContract } from '@luqu/contracts';

const source = Schema.Struct({ id: Schema.String, sha256: Schema.String });
const schema = Schema.Struct({
  id: Schema.String,
  source: Schema.String,
  pointer: Schema.String,
  schema: Schema.Json,
});
const parameter = Schema.Struct({
  name: Schema.String,
  in: Schema.Literals(['path', 'query', 'header']),
  required: Schema.Boolean,
  schema: Schema.String,
  style: Schema.optionalKey(Schema.Literal('form')),
  explode: Schema.optionalKey(Schema.Literal(true)),
});
const response = Schema.Struct({
  status: Schema.Number,
  schema: Schema.optionalKey(Schema.String),
});
const operation = Schema.Struct({
  id: Schema.String,
  method: Schema.Literals(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
  path: Schema.String,
  parameters: Schema.Array(parameter),
  requestBody: Schema.optionalKey(
    Schema.Struct({ required: Schema.Boolean, schema: Schema.String }),
  ),
  responses: Schema.Array(response),
  source: Schema.String,
  pointer: Schema.String,
});
const contract = Schema.Struct({
  version: Schema.Literal(1),
  protocol: Schema.Literal('http'),
  sources: Schema.Array(source),
  schemas: Schema.Array(schema),
  operations: Schema.Array(operation),
});
const decode = Schema.decodeUnknownSync(contract, { onExcessProperty: 'error' });

function validateProjectOperationShapes(input: unknown): void {
  if (
    typeof input !== 'object' ||
    input === null ||
    !('operations' in input) ||
    !Array.isArray(input.operations)
  )
    return;
  for (const candidate of input.operations as readonly unknown[])
    validateProjectOperationShape(candidate);
}

function validateProjectOperationShape(candidate: unknown): void {
  try {
    Schema.decodeUnknownSync(operation, { onExcessProperty: 'error' })(candidate);
  } catch {
    const id: unknown =
      typeof candidate === 'object' && candidate !== null && 'id' in candidate
        ? candidate.id
        : undefined;
    throw new Error(
      `Unsupported project client operation: ${typeof id === 'string' ? id : 'unknown'}`,
    );
  }
}

function validateOperationSchemas(
  entry: PortableHttpContract['operations'][number],
  schemas: ReadonlyMap<string, unknown>,
  projectClients: boolean,
): void {
  try {
    for (const param of entry.parameters) validateParameterSchema(param, schemas);
  } catch (error) {
    if (!projectClients) throw error;
    throw new Error(`Unsupported parameter schema in operation: ${entry.id}`, { cause: error });
  }
}

export function decodeContract(input: unknown, projectClients = false): PortableHttpContract {
  if (projectClients) validateProjectOperationShapes(input);
  const value = decode(input);
  const sourceIds = new Set(value.sources.map((item) => item.id));
  const schemaIds = new Set(value.schemas.map((item) => item.id));
  if (sourceIds.size !== value.sources.length || schemaIds.size !== value.schemas.length)
    throw new Error('Duplicate source or schema identity');
  validateProvenance(value, sourceIds);
  validateOperations(value.operations, schemaIds, sourceIds, projectClients);
  const schemas = new Map(value.schemas.map((item) => [item.id, item.schema]));
  for (const entry of value.operations) validateOperationSchemas(entry, schemas, projectClients);
  return value;
}

function validateProvenance(value: PortableHttpContract, sourceIds: ReadonlySet<string>): void {
  for (const item of value.sources)
    if (!/^root\d+\/.+/.test(item.id) || !/^[a-f0-9]{64}$/.test(item.sha256))
      throw new Error(`Invalid source: ${item.id}`);
  for (const item of value.schemas)
    if (!sourceIds.has(item.source) || item.id !== `${item.source}#${item.pointer}`)
      throw new Error(`Invalid schema provenance: ${item.id}`);
}

function validateParameterSchema(
  param: PortableHttpContract['operations'][number]['parameters'][number],
  schemas: ReadonlyMap<string, unknown>,
): void {
  const seen = new Set<string>();
  let current: unknown = schemas.get(param.schema);
  let arrays = param.in === 'query';
  for (;;) {
    const object = parameterSchemaObject(current, param.schema);
    const ref = '$ref' in object && typeof object.$ref === 'string' ? object.$ref : undefined;
    if (ref !== undefined) {
      if (seen.has(ref)) throw new Error(`Cyclic parameter schema: ${param.schema}`);
      seen.add(ref);
      current = schemas.get(ref);
      continue;
    }
    if (isScalarSchema(object)) return;
    if (arrays && isArraySchema(object)) {
      arrays = false;
      current = object.items;
      continue;
    }
    throw new Error(`Unsupported parameter schema: ${param.schema}`);
  }
}

function parameterSchemaObject(value: unknown, id: string): object {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error(`Unsupported parameter schema: ${id}`);
  return value;
}

function isScalarSchema(value: object): boolean {
  return (
    'type' in value &&
    typeof value.type === 'string' &&
    ['string', 'number', 'integer', 'boolean'].includes(value.type)
  );
}

function isArraySchema(value: object): value is { readonly items: unknown } {
  return 'type' in value && value.type === 'array' && 'items' in value;
}

function validateOperations(
  operations: PortableHttpContract['operations'],
  schemaIds: ReadonlySet<string>,
  sourceIds: ReadonlySet<string>,
  projectClients: boolean,
): void {
  const operationIds = new Set<string>();
  for (const item of operations) {
    if (!projectClients && (item.id === 'raw' || item.id === 'result'))
      throw new Error(`Unsupported operationId reserved by generated client: ${item.id}`);
    if (
      operationIds.has(item.id) ||
      !sourceIds.has(item.source) ||
      (projectClients ? item.id.length === 0 : !/^[A-Za-z_$][\w$]*$/.test(item.id))
    )
      throw new Error(`Invalid operation: ${item.id}`);
    operationIds.add(item.id);
    validateOperation(item, schemaIds, projectClients);
  }
}

function validateOperation(
  item: PortableHttpContract['operations'][number],
  schemaIds: ReadonlySet<string>,
  projectClients: boolean,
): void {
  validatePath(item, projectClients);
  validateParameters(item);
  if (item.parameters.some((entry) => !schemaIds.has(entry.schema)))
    throw new Error(`Unknown parameter schema: ${item.id}`);
  if (item.requestBody && !schemaIds.has(item.requestBody.schema))
    throw new Error(`Unknown request body schema: ${item.id}`);
  if ((item.method === 'GET' || (projectClients && item.method === 'DELETE')) && item.requestBody)
    throw new Error(`${item.method} request bodies are unsupported: ${item.id}`);
  validateResponses(item, schemaIds);
}

function validatePath(
  item: PortableHttpContract['operations'][number],
  projectClients: boolean,
): void {
  if (
    projectClients &&
    !/^\/(?:(?:[A-Za-z0-9_-]+|\{[A-Za-z_][A-Za-z0-9_]*\})(?:\/(?:[A-Za-z0-9_-]+|\{[A-Za-z_][A-Za-z0-9_]*\}))*\/?)?$/.test(
      item.path,
    )
  )
    throw new Error(`Unsupported path in operation: ${item.id}`);
  if (
    !item.path.startsWith('/') ||
    /[:?#]/.test(item.path) ||
    /[{}]/.test(item.path.replaceAll(/\{[A-Za-z0-9_]+\}/g, ''))
  )
    throw new Error(`Unsupported path: ${item.path}`);
}

function validateParameters(item: PortableHttpContract['operations'][number]): void {
  const names = item.parameters.filter((entry) => entry.in === 'path').map((entry) => entry.name);
  const keys = item.parameters.map(
    (entry) => `${entry.in}:${entry.in === 'header' ? entry.name.toLowerCase() : entry.name}`,
  );
  const placeholders = [...item.path.matchAll(/\{([^{}]+)\}/g)].map((match) => match[1]);
  if (
    new Set(keys).size !== keys.length ||
    new Set(placeholders).size !== placeholders.length ||
    item.parameters.some((entry) => invalidParameter(entry, placeholders)) ||
    placeholders.some((name) => name === undefined || !names.includes(name))
  )
    throw new Error(`Invalid parameters: ${item.id}`);
}

function invalidParameter(
  entry: PortableHttpContract['operations'][number]['parameters'][number],
  placeholders: readonly (string | undefined)[],
): boolean {
  return (
    !/^[A-Za-z0-9_-]+$/.test(entry.name) ||
    (entry.in === 'path' && (!entry.required || !placeholders.includes(entry.name))) ||
    (entry.in !== 'query' && (entry.style !== undefined || entry.explode !== undefined))
  );
}

function validateResponses(
  item: PortableHttpContract['operations'][number],
  schemaIds: ReadonlySet<string>,
): void {
  const statuses = new Set<number>();
  for (const entry of item.responses) {
    if (
      !Number.isInteger(entry.status) ||
      entry.status < 100 ||
      entry.status > 599 ||
      statuses.has(entry.status) ||
      (entry.schema !== undefined && !schemaIds.has(entry.schema))
    )
      throw new Error(`Invalid response: ${item.id}`);
    statuses.add(entry.status);
  }
  if (!item.responses.some((entry) => entry.status >= 200 && entry.status < 300))
    throw new Error(`Missing success response: ${item.id}`);
}
