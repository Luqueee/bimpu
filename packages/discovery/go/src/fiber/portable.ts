import type { PortableHttpContract, PortableSchema } from '@luqu/contracts';
import type { FiberLocation, FiberReport } from './report';

function pointer(at: FiberLocation): string {
  return `/fiber/${at.offset}`;
}

function portableSchema(
  value: { readonly at: FiberLocation; readonly schema: PortableSchema['schema'] },
  suffix: string,
): PortableSchema {
  const source = `root0/${value.at.file}`;
  const schemaPointer = `${pointer(value.at)}/${suffix}`;
  return { id: `${source}#${schemaPointer}`, source, pointer: schemaPointer, schema: value.schema };
}

function portableParameters(
  operation: FiberReport['operations'][number],
  schemas: PortableSchema[],
) {
  const entries = [
    ...(operation.params ?? []).map((param) => ({
      ...param,
      in: 'path' as const,
      required: true,
      suffix: 'param',
    })),
    ...(operation.query ?? []).map((param) => ({
      ...param,
      in: 'query' as const,
      suffix: 'query',
    })),
    ...(operation.headers ?? []).map((param) => ({
      ...param,
      in: 'header' as const,
      suffix: 'header',
    })),
  ];
  return entries.map((param) => {
    const schema = portableSchema(
      { at: param.at, schema: { type: 'string' } },
      `${param.suffix}/${operation.id}/${param.name}`,
    );
    schemas.push(schema);
    return { name: param.name, in: param.in, required: param.required, schema: schema.id };
  });
}

export function portableContract(report: FiberReport): PortableHttpContract {
  const schemas: PortableSchema[] = [];
  const operations = report.operations.map((operation) => {
    const body = operation.body && portableSchema(operation.body, `body/${operation.id}`);
    if (body) schemas.push(body);
    const responses = operation.responses.map((response) => {
      const schema = portableSchema(response, `response/${operation.id}/${response.status}`);
      schemas.push(schema);
      return { status: response.status, schema: schema.id };
    });
    const parameters = portableParameters(operation, schemas);
    return {
      id: operation.id,
      method: operation.method,
      path: operation.path.replaceAll(/:([A-Za-z_][A-Za-z0-9_]*)/g, '{$1}'),
      parameters,
      ...(body && { requestBody: { required: true, schema: body.id } }),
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
