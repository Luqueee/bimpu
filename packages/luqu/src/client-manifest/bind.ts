import { createHttpClient } from '@luqu/http';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import { decodeManifest } from './schema';
import type { ManifestOperation, ManifestService } from './schema';
import {
  requestBody,
  requestHeaders,
  requestParameters,
  validators,
  type ResolveValidator,
} from './validators';

export interface ProjectSession {
  readonly project: string;
  readonly manifest: string;
  readonly urls: Readonly<Record<string, string>>;
}

// responseValidators conserva únicamente estados declarados con sus validadores.
function responseValidators(operation: ManifestOperation, resolve: ResolveValidator) {
  const responses = new Map<number, StandardSchemaV1 | undefined>();
  for (const { status, schema } of operation.responses) {
    if (!Number.isInteger(status) || status < 200 || status > 599 || responses.has(status))
      throw new Error(`Invalid response in client operation ${operation.id}: ${status}`);
    responses.set(status, schema === undefined ? undefined : resolve(schema));
  }
  if (![...responses.keys()].some((status) => status < 300))
    throw new Error(`No successful response for ${operation.id}`);
  return Object.fromEntries(responses);
}

function validateClientOperation(operation: ManifestOperation): void {
  if (
    !/^[A-Za-z_$][\w$]*$/.test(operation.id) ||
    !/^\/(?:(?:[A-Za-z0-9_-]+|\{[A-Za-z_][A-Za-z0-9_]*\})(?:\/(?:[A-Za-z0-9_-]+|\{[A-Za-z_][A-Za-z0-9_]*\}))*\/?)?$/.test(
      operation.path,
    ) ||
    ((operation.method === 'GET' || operation.method === 'DELETE') && operation.body !== undefined)
  )
    throw new Error(`Invalid client operation ${operation.id}`);
}

function bindOperation(operation: ManifestOperation, resolve: ResolveValidator) {
  validateClientOperation(operation);
  const placeholders = [...operation.path.matchAll(/\{([^{}]+)\}/g)].map((match) => match[1]);
  const params = operation.params ?? [];
  if (
    new Set(placeholders).size !== placeholders.length ||
    params.length !== placeholders.length ||
    params.some((param) => !placeholders.includes(param.name))
  )
    throw new Error(`Invalid client parameters ${operation.id}`);
  return {
    method: operation.method,
    path: operation.path,
    input: {
      path: requestParameters(
        params.map((param) => ({ ...param, required: true })),
        resolve,
      ),
      query: requestParameters(operation.query ?? [], resolve),
      body: requestBody(operation.body, resolve),
      headers: requestHeaders(operation.headers ?? [], resolve),
    },
    responses: responseValidators(operation, resolve),
  };
}

// bindService valida el contrato y delega la serialización y el transporte al adaptador HTTP.
function bindService(baseUrl: string, service: ManifestService) {
  const resolve = validators(service.definitions);
  const contract = Object.fromEntries(
    service.operations.map((operation) => [operation.id, bindOperation(operation, resolve)]),
  );
  if (Object.keys(contract).length !== service.operations.length)
    throw new Error('Duplicate project client operation');
  const client = createHttpClient({
    baseUrl,
    contract,
    fetch: (url, init) => fetch(url, { ...init, redirect: 'error' }),
  });
  return Object.fromEntries(
    service.operations.map(({ id }) => [
      id,
      (
        input?: {
          readonly path?: unknown;
          readonly query?: unknown;
          readonly body?: unknown;
          readonly headers?: unknown;
        },
        signal?: AbortSignal,
      ) => client.result(id, input, signal ? { signal } : undefined),
    ]),
  );
}

// bindClients vincula los servicios del manifiesto con la sesión activa.
export function bindClients(name: string, session: ProjectSession) {
  const manifest = decodeManifest(JSON.parse(session.manifest));
  if (session.project !== name || manifest.project !== name)
    throw new Error(`No active Luqu project ${name}`);
  return Object.fromEntries(
    Object.entries(manifest.services).map(([id, service]) => {
      const url = Object.hasOwn(session.urls, id) ? session.urls[id] : undefined;
      if (!url) throw new Error(`No running service ${name}/${id}`);
      return [id, bindService(url, service)];
    }),
  );
}
