import { assembleHttpContract, ContractAssemblyError } from '@luqu/contracts';
import type {
  DiscoveredOperation,
  DiscoveredParameter,
  DiscoveredSchema,
  PortableHttpContract,
} from '@luqu/contracts';
import { parseRoutePattern } from '@luqu/discovery';
import { FiberSourceError } from './errors';
import type { FiberLocation, FiberReport } from './report';

function pointer(at: FiberLocation): string {
  return `/fiber/${at.offset}`;
}

function discoveredSchema(
  value: { readonly at: FiberLocation; readonly schema: DiscoveredSchema['schema'] },
  suffix: string,
): DiscoveredSchema {
  return { file: value.at.file, pointer: `${pointer(value.at)}/${suffix}`, schema: value.schema };
}

function parameters(operation: FiberReport['operations'][number]): DiscoveredParameter[] {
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
  return entries.map((param) => ({
    ...discoveredSchema(
      { at: param.at, schema: { type: 'string' } },
      `${param.suffix}/${operation.id}/${param.name}`,
    ),
    name: param.name,
    in: param.in,
    required: param.required,
  }));
}

function discoveredOperation(operation: FiberReport['operations'][number]): DiscoveredOperation {
  const body = operation.body && discoveredSchema(operation.body, `body/${operation.id}`);
  return {
    id: operation.id,
    method: operation.method,
    path: parseRoutePattern(operation.path, { trailingSlash: true })?.template ?? operation.path,
    file: operation.route.file,
    pointer: pointer(operation.route),
    parameters: parameters(operation),
    ...(body && { body }),
    responses: operation.responses.map((response) => ({
      ...discoveredSchema(response, `response/${operation.id}/${response.status}`),
      status: response.status,
    })),
  };
}

export function portableContract(report: FiberReport): PortableHttpContract {
  try {
    return assembleHttpContract({
      sources: report.sources.map(({ path, sha256 }) => ({ file: path, sha256 })),
      operations: report.operations.map(discoveredOperation),
    });
  } catch (error) {
    if (error instanceof ContractAssemblyError)
      throw new FiberSourceError('FIBER_IMPORT_FAILED', error.message, { cause: error });
    throw error;
  }
}
