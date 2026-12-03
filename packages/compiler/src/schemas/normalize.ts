import type { JsonValue, PortableSchema } from '@bimpu/contracts';
import { type Documents, type Document, record } from '../documents';

const scalarKeys: Readonly<Record<string, true>> = Object.fromEntries(
  [
    'type',
    'title',
    'description',
    'default',
    'examples',
    'deprecated',
    'enum',
    'const',
    'minimum',
    'maximum',
    'exclusiveMinimum',
    'exclusiveMaximum',
    'multipleOf',
    'minLength',
    'maxLength',
    'pattern',
    'minItems',
    'maxItems',
    'uniqueItems',
    'minProperties',
    'maxProperties',
    'required',
  ].map((key) => [key, true]),
);
const schemaKeys: Readonly<Record<string, true>> = {
  items: true,
  additionalProperties: true,
  not: true,
};
const listKeys: Readonly<Record<string, true>> = { allOf: true, anyOf: true, oneOf: true };
const mapKeys: Readonly<Record<string, true>> = {
  properties: true,
  $defs: true,
  patternProperties: true,
};
function json(value: unknown, where: string, depth = 0): JsonValue {
  if (depth > 100) throw new Error(`${where}: maximum nesting exceeded`);
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (Array.isArray(value)) return value.map((item) => json(item, where, depth + 1));
  const object = record(value, where);
  return Object.fromEntries(
    Object.entries(object).map(([key, item]) => [key, json(item, where, depth + 1)]),
  );
}

export class Schemas {
  private readonly entries = new Map<string, PortableSchema>();
  private readonly active = new Set<string>();
  constructor(private readonly documents: Documents) {}

  async add(document: Document, pointer: string, input: unknown): Promise<string> {
    const id = `${document.id}#${pointer}`;
    if (this.entries.has(id) || this.active.has(id)) return id;
    this.active.add(id);
    const schema = await this.normalize(document, input, id, 0);
    this.active.delete(id);
    this.entries.set(id, { id, source: document.id, pointer, schema });
    return id;
  }

  private async normalize(
    document: Document,
    input: unknown,
    where: string,
    depth: number,
  ): Promise<JsonValue> {
    if (depth > 100) throw new Error(`${where}: maximum schema nesting exceeded`);
    if (typeof input === 'boolean') return input;
    const object = record(input, where);
    const output: Record<string, JsonValue> = {};
    for (const [key, value] of Object.entries(object)) {
      output[key] = await this.normalizeKeyword({ document, object, where, depth }, key, value);
    }
    return output;
  }

  private async normalizeKeyword(
    context: { document: Document; object: Record<string, unknown>; where: string; depth: number },
    key: string,
    value: unknown,
  ): Promise<JsonValue> {
    const { document, object, where, depth } = context;
    if (key === '$ref') {
      if (typeof value !== 'string' || Object.keys(object).length !== 1)
        throw new Error(`${where}: $ref must be a string without siblings`);
      const target = await this.documents.reference(document, value);
      return this.add(target.document, target.fragment, target.value);
    }
    if (Object.hasOwn(scalarKeys, key)) return json(value, `${where}/${key}`);
    if (Object.hasOwn(schemaKeys, key))
      return this.normalize(document, value, `${where}/${key}`, depth + 1);
    if (Object.hasOwn(listKeys, key)) {
      if (!Array.isArray(value)) throw new Error(`${where}/${key}: expected an array`);
      return Promise.all(value.map((item) => this.normalize(document, item, where, depth + 1)));
    }
    if (Object.hasOwn(mapKeys, key)) {
      const children = record(value, `${where}/${key}`);
      const pairs = await Promise.all(
        Object.entries(children).map(
          async ([name, child]) =>
            [name, await this.normalize(document, child, where, depth + 1)] as const,
        ),
      );
      return Object.fromEntries(pairs);
    }
    throw new Error(`${where}: unsupported schema keyword ${key}`);
  }
  requirePathScalar(id: string): void {
    const seen = new Set<string>();
    let current = id;
    while (!seen.has(current)) {
      seen.add(current);
      const schema = this.entries.get(current)?.schema;
      const object = record(schema, current);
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

  all(): readonly PortableSchema[] {
    return [...this.entries.values()].toSorted((a, b) => a.id.localeCompare(b.id));
  }
}
