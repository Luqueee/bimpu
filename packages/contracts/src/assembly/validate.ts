import { ContractAssemblyError } from './model';
import type { DiscoveredOperation } from './model';

export function validateOperation(operation: DiscoveredOperation, ids: Set<string>): void {
  const fail = (message: string): never => {
    throw new ContractAssemblyError(`${message}: ${operation.id}`, operation.id);
  };
  if (ids.has(operation.id)) fail('Duplicate operation ID');
  ids.add(operation.id);
  const names = new Set<string>();
  const pathParams: string[] = [];
  for (const parameter of operation.parameters) {
    const key = `${parameter.in}\0${parameter.name}`;
    if (names.has(key)) fail('Duplicate parameter');
    names.add(key);
    if (parameter.in === 'path') {
      if (!parameter.required) fail('Path parameter must be required');
      pathParams.push(parameter.name);
    }
  }
  const placeholders = [...operation.path.matchAll(/\{([^{}]+)\}/g)].map((match) => match[1]);
  if (
    placeholders.length !== pathParams.length ||
    placeholders.some((name, index) => name !== pathParams[index])
  )
    fail('Path parameters do not match placeholders');
  if (operation.body && !['POST', 'PUT', 'PATCH'].includes(operation.method))
    fail('Body is not allowed');
  validateResponses(operation, fail);
}

function validateResponses(operation: DiscoveredOperation, fail: (message: string) => never): void {
  const statuses = new Set<number>();
  for (const { status } of operation.responses) {
    if (!Number.isInteger(status) || status < 200 || status > 599 || statuses.has(status))
      fail('Invalid response status');
    statuses.add(status);
  }
  if (!operation.responses.some(({ status }) => status >= 200 && status < 300))
    fail('Missing success response');
}
