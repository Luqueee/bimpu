import Ajv2020 from 'ajv/dist/2020.js';
import type { JsonValue, PortableHttpContract } from '@bimpu/contracts';

export interface SchemaBundle {
  readonly schema: { readonly $defs: Readonly<Record<string, JsonValue>> };
  readonly names: ReadonlyMap<string, string>;
}

const supported: Readonly<Record<string, true>> = Object.fromEntries(
  [
    '$ref',
    '$defs',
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
    'items',
    'additionalProperties',
    'not',
    'allOf',
    'anyOf',
    'oneOf',
    'properties',
    'patternProperties',
  ].map((key) => [key, true]),
);
function jsonArray(value: JsonValue): value is readonly JsonValue[] {
  return Array.isArray(value);
}

function rewriteNested(
  key: string,
  child: JsonValue,
  names: ReadonlyMap<string, string>,
): JsonValue {
  if (['items', 'additionalProperties', 'not'].includes(key)) return rewrite(child, names);
  if (['allOf', 'anyOf', 'oneOf'].includes(key) && jsonArray(child))
    return child.map((item) => rewrite(item, names));
  if (
    ['properties', '$defs', 'patternProperties'].includes(key) &&
    child !== null &&
    typeof child === 'object' &&
    !Array.isArray(child)
  ) {
    return Object.fromEntries(
      Object.entries(child).map(([name, item]) => [name, rewrite(item, names)]),
    );
  }
  return child;
}

function rewrite(value: JsonValue, names: ReadonlyMap<string, string>): JsonValue {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => {
      if (!Object.hasOwn(supported, key)) throw new Error(`Unsupported schema keyword: ${key}`);
      if (key === '$ref' && Object.keys(value).length !== 1)
        throw new Error('Schema $ref siblings are unsupported');
      if (key === '$ref') {
        if (typeof child !== 'string') throw new Error('Schema reference must be a string');
        if (!names.has(child)) throw new Error(`Unknown schema reference: ${child}`);
        return [key, `#/$defs/${names.get(child)}`];
      }
      return [key, rewriteNested(key, child, names)];
    }),
  );
}

export function bundleSchemas(contract: PortableHttpContract): SchemaBundle {
  const names = new Map(contract.schemas.map((schema, index) => [schema.id, `schema${index}`]));
  const definitions = Object.fromEntries(
    contract.schemas.map((item) => {
      const name = names.get(item.id);
      if (name === undefined) throw new Error(`Missing schema: ${item.id}`);
      return [name, rewrite(item.schema, names)];
    }),
  );
  const schema = { $defs: definitions };
  const ajv = new Ajv2020({ strict: true, allErrors: true });
  for (const name of names.values()) ajv.compile({ ...schema, $ref: `#/$defs/${name}` });
  return { schema, names };
}
