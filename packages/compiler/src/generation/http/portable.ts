import { Schema } from 'effect';
import type { PortableHttpContract } from '@bimpu/contracts';

const source = Schema.Struct({ id: Schema.String, sha256: Schema.String });
const schema = Schema.Struct({
  id: Schema.String,
  source: Schema.String,
  pointer: Schema.String,
  schema: Schema.Json,
});
const parameter = Schema.Struct({
  name: Schema.String,
  in: Schema.Literal('path'),
  required: Schema.Literal(true),
  schema: Schema.String,
});
const response = Schema.Struct({
  status: Schema.Number,
  schema: Schema.optionalKey(Schema.String),
});
const operation = Schema.Struct({
  id: Schema.String,
  method: Schema.Literal('GET'),
  path: Schema.String,
  parameters: Schema.Array(parameter),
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

export function decodeContract(input: unknown): PortableHttpContract {
  const value = decode(input);
  const sourceIds = new Set(value.sources.map((item) => item.id));
  const schemaIds = new Set(value.schemas.map((item) => item.id));
  if (sourceIds.size !== value.sources.length || schemaIds.size !== value.schemas.length)
    throw new Error('Duplicate source or schema identity');
  for (const item of value.sources)
    if (!/^root\d+\/.+/.test(item.id) || !/^[a-f0-9]{64}$/.test(item.sha256))
      throw new Error(`Invalid source: ${item.id}`);
  for (const item of value.schemas)
    if (!sourceIds.has(item.source) || item.id !== `${item.source}#${item.pointer}`)
      throw new Error(`Invalid schema provenance: ${item.id}`);
  validateOperations(value.operations, schemaIds, sourceIds);
  return value;
}

function validateOperations(
  operations: PortableHttpContract['operations'],
  schemaIds: ReadonlySet<string>,
  sourceIds: ReadonlySet<string>,
): void {
  const operationIds = new Set<string>();
  for (const item of operations) {
    if (item.id === 'raw' || item.id === 'result')
      throw new Error(`Unsupported operationId reserved by generated client: ${item.id}`);
    if (
      operationIds.has(item.id) ||
      !sourceIds.has(item.source) ||
      !/^[A-Za-z_$][\w$]*$/.test(item.id)
    )
      throw new Error(`Invalid operation: ${item.id}`);
    operationIds.add(item.id);
    validateOperation(item, schemaIds);
  }
}

function validateOperation(
  item: PortableHttpContract['operations'][number],
  schemaIds: ReadonlySet<string>,
): void {
  if (
    !item.path.startsWith('/') ||
    /[:?#]/.test(item.path) ||
    /[{}]/.test(item.path.replaceAll(/\{[A-Za-z0-9_]+\}/g, ''))
  )
    throw new Error(`Unsupported path: ${item.path}`);
  const names = item.parameters.map((entry) => entry.name);
  const placeholders = [...item.path.matchAll(/\{([^{}]+)\}/g)].map((match) => match[1]);
  if (
    new Set(names).size !== names.length ||
    names.some((name) => !/^[A-Za-z0-9_]+$/.test(name) || !placeholders.includes(name)) ||
    placeholders.some((name) => name === undefined || !names.includes(name))
  )
    throw new Error(`Invalid parameters: ${item.id}`);
  if (item.parameters.some((entry) => !schemaIds.has(entry.schema)))
    throw new Error(`Unknown parameter schema: ${item.id}`);
  validateResponses(item, schemaIds);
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
