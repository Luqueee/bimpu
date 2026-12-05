import type { DatabaseSchema, Resource } from '@luqu/runtime';

/**
 * The read client of a database resource, typed by its generated schema; see `Luqu.bind` with `schema`.
 *
 * @throws At the first session that opens it, if the resource offers no client.
 */
export function databaseClient(schema: DatabaseSchema) {
  return (outputs: Readonly<Record<string, string>>, resource: Resource): Promise<unknown> => {
    const source = resource.schema;
    if (!source?.client) throw new Error('This resource offers no database client');
    return source.client(outputs, schema);
  };
}
