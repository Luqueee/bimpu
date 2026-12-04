import type { PortableHttpContract, PortableSchema } from '@bimpu/contracts';
import type { FiberLocation, FiberReport } from './report';

function pointer(at: FiberLocation): string {
  return `/fiber/${at.offset}`;
}

function portableSchema(
  value: FiberReport['operations'][number]['body'],
  suffix: string,
): PortableSchema {
  const source = `root0/${value.at.file}`;
  const schemaPointer = `${pointer(value.at)}/${suffix}`;
  return { id: `${source}#${schemaPointer}`, source, pointer: schemaPointer, schema: value.schema };
}

export function portableContract(report: FiberReport): PortableHttpContract {
  const schemas: PortableSchema[] = [];
  const operations = report.operations.map((operation) => {
    const body = portableSchema(operation.body, `body/${operation.id}`);
    schemas.push(body);
    const responses = operation.responses.map((response) => {
      const schema = portableSchema(response, `response/${operation.id}/${response.status}`);
      schemas.push(schema);
      return { status: response.status, schema: schema.id };
    });
    const parameters = (operation.headers ?? []).map((header) => {
      const schema = portableSchema(
        { at: header.at, schema: { type: 'string' } },
        `header/${operation.id}/${header.name}`,
      );
      schemas.push(schema);
      return {
        name: header.name,
        in: 'header' as const,
        required: header.required,
        schema: schema.id,
      };
    });
    return {
      id: operation.id,
      method: 'POST' as const,
      path: operation.path,
      parameters,
      requestBody: { required: true, schema: body.id },
      responses,
      source: `root0/${operation.route.file}`,
      pointer: pointer(operation.route),
    };
  });
  return {
    version: 1,
    protocol: 'http',
    sources: report.sources
      .map(({ path, sha256 }) => ({ id: `root0/${path}`, sha256 }))
      .toSorted((left, right) => left.id.localeCompare(right.id)),
    schemas,
    operations,
  };
}
