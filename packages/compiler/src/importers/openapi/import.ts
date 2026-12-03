import type {
  PortableHttpContract,
  PortableHttpOperation,
  PortableHttpParameter,
  PortableHttpResponse,
} from '@bimpu/contracts';
import { bundleSchemas, Schemas } from '../../schemas/json-schema';
import { Documents, type Document, type DocumentSession, record } from '../../documents';

export interface OpenApiImportOptions {
  readonly roots: readonly string[];
}
type Located = {
  readonly document: Document;
  readonly pointer: string;
  readonly object: Record<string, unknown>;
};
type ImportContext = {
  readonly documents: DocumentSession;
  readonly schemas: Schemas;
  readonly document: Document;
};

const token = (value: string): string => value.replaceAll('~', '~0').replaceAll('/', '~1');

function only(object: Record<string, unknown>, allowed: readonly string[], where: string): void {
  for (const key of Object.keys(object)) {
    if (!allowed.includes(key)) throw new Error(`${where}: unsupported field ${key}`);
  }
}

async function dereference(
  documents: DocumentSession,
  document: Document,
  pointer: string,
  value: unknown,
): Promise<Located> {
  let located = { document, pointer, object: record(value, `${document.id}#${pointer}`) };
  const seen = new Set<string>();
  while ('$ref' in located.object) {
    only(located.object, ['$ref'], `${located.document.id}#${located.pointer}`);
    if (typeof located.object.$ref !== 'string') throw new Error('Reference must be a string');
    const next = await documents.reference(located.document, located.object.$ref);
    const id = `${next.document.id}#${next.fragment}`;
    if (seen.has(id)) throw new Error(`Cyclic non-schema reference: ${id}`);
    seen.add(id);
    located = { document: next.document, pointer: next.fragment, object: record(next.value, id) };
  }
  return located;
}

function requirePathScalar(schemas: Schemas, id: string): void {
  const seen = new Set<string>();
  let current = id;
  while (!seen.has(current)) {
    seen.add(current);
    const object = record(schemas.get(current)?.schema, current);
    if (typeof object.$ref === 'string') {
      current = object.$ref;
    } else if (
      typeof object.type === 'string' &&
      ['string', 'number', 'integer', 'boolean'].includes(object.type)
    ) {
      return;
    } else {
      throw new Error(`${id}: path parameter must use a scalar schema`);
    }
  }
  throw new Error(`${id}: cyclic path parameter schema`);
}

async function parameter(
  { documents, schemas, document }: ImportContext,
  pointer: string,
  input: unknown,
): Promise<PortableHttpParameter> {
  const item = await dereference(documents, document, pointer, input);
  only(item.object, ['name', 'in', 'required', 'schema', 'description', 'deprecated'], pointer);
  const { name, schema } = item.object;
  if (
    typeof name !== 'string' ||
    !/^[A-Za-z0-9_]+$/.test(name) ||
    item.object.in !== 'path' ||
    item.object.required !== true ||
    schema === undefined
  ) {
    throw new Error(`${pointer}: only required named path parameters with schemas are supported`);
  }
  const schemaId = await schemas.add(item.document, `${item.pointer}/schema`, schema);
  requirePathScalar(schemas, schemaId);
  return { name, in: 'path', required: true, schema: schemaId };
}

async function response(
  { documents, schemas, document }: ImportContext,
  pointer: string,
  status: string,
  input: unknown,
): Promise<PortableHttpResponse> {
  if (!/^[1-5]\d\d$/.test(status))
    throw new Error(`${pointer}: only explicit numeric response statuses are supported`);
  const item = await dereference(documents, document, pointer, input);
  only(item.object, ['description', 'content'], pointer);
  if (typeof item.object.description !== 'string')
    throw new Error(`${pointer}: response description is required`);
  if (item.object.content === undefined) return { status: Number(status) };
  const content = record(item.object.content, `${pointer}/content`);
  only(content, ['application/json'], `${pointer}/content`);
  const media = record(content['application/json'], `${pointer}/content/application~1json`);
  only(media, ['schema'], pointer);
  if (media.schema === undefined) throw new Error(`${pointer}: JSON response schema is required`);
  const schema = await schemas.add(
    item.document,
    `${item.pointer}/content/application~1json/schema`,
    media.schema,
  );
  return { status: Number(status), schema };
}

function validateParameters(
  path: string,
  pointer: string,
  parameters: readonly PortableHttpParameter[],
): void {
  const names = parameters.map((entry) => entry.name);
  const placeholders = [...path.matchAll(/\{([^{}]+)\}/g)].map((match) => match[1]);
  if (
    new Set(names).size !== names.length ||
    placeholders.some((name) => name === undefined || !names.includes(name)) ||
    names.some((name) => !placeholders.includes(name))
  ) {
    throw new Error(`${pointer}: path parameters must match path placeholders exactly`);
  }
}

async function operation(
  context: ImportContext,
  path: string,
  input: unknown,
): Promise<PortableHttpOperation> {
  const { document } = context;
  const pointer = `/paths/${token(path)}/get`;
  const item = record(input, pointer);
  only(
    item,
    ['operationId', 'summary', 'description', 'tags', 'deprecated', 'parameters', 'responses'],
    pointer,
  );
  if (typeof item.operationId !== 'string' || !/^[A-Za-z_$][\w$]*$/.test(item.operationId))
    throw new Error(`${pointer}: valid operationId is required`);
  const list = item.parameters ?? [];
  if (!Array.isArray(list)) throw new Error(`${pointer}: parameters must be an array`);
  const parameters: PortableHttpParameter[] = [];
  for (const [index, value] of list.entries())
    parameters.push(await parameter(context, `${pointer}/parameters/${index}`, value));
  validateParameters(path, pointer, parameters);
  const responsesObject = record(item.responses, `${pointer}/responses`);
  const responses: PortableHttpResponse[] = [];
  for (const [status, value] of Object.entries(responsesObject))
    responses.push(await response(context, `${pointer}/responses/${token(status)}`, status, value));
  if (!responses.some(({ status }) => status >= 200 && status < 300))
    throw new Error(`${pointer}: a successful response is required`);
  responses.sort((a, b) => a.status - b.status);
  return {
    id: item.operationId,
    method: 'GET',
    path,
    parameters,
    responses,
    source: document.id,
    pointer,
  };
}

function validatePath(path: string): void {
  if (
    !path.startsWith('/') ||
    /[:?#]/.test(path) ||
    /[{}]/.test(path.replaceAll(/\{[A-Za-z0-9_]+\}/g, ''))
  )
    throw new Error(`Unsupported path: ${path}`);
}

export async function importOpenApi(
  path: string,
  options: OpenApiImportOptions,
): Promise<PortableHttpContract> {
  return importDocuments(path, await Documents.create(options.roots));
}

export async function importDocuments(
  path: string,
  documents: DocumentSession,
): Promise<PortableHttpContract> {
  const document = await documents.load(path);
  const root = record(document.value, document.id);
  only(root, ['openapi', 'info', 'paths', 'components', 'tags', 'externalDocs'], document.id);
  if (typeof root.openapi !== 'string' || !/^3\.1\.\d+$/.test(root.openapi))
    throw new Error('Only OpenAPI 3.1 is supported');
  const paths = record(root.paths, `${document.id}#/paths`);
  const schemas = new Schemas(documents);
  const operations: PortableHttpOperation[] = [];
  for (const [pathName, value] of Object.entries(paths).toSorted(([a], [b]) =>
    a.localeCompare(b),
  )) {
    validatePath(pathName);
    const pathItem = record(value, pathName);
    only(pathItem, ['get', 'summary', 'description'], pathName);
    if (pathItem.get === undefined) throw new Error(`${pathName}: GET operation required`);
    operations.push(await operation({ documents, schemas, document }, pathName, pathItem.get));
  }
  if (new Set(operations.map((item) => item.id)).size !== operations.length)
    throw new Error('Duplicate operationId');
  const contract: PortableHttpContract = {
    version: 1,
    protocol: 'http',
    sources: documents.sources(),
    schemas: schemas.all(),
    operations,
  };
  if (operations.length > 20 || contract.schemas.length > 128)
    throw new Error('Compiler slice limit exceeded: maximum 20 operations and 128 schemas');
  bundleSchemas(contract.schemas);
  return contract;
}
