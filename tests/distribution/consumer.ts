import type {
  checkGenerated,
  generateClient,
  importOpenApi,
  writeGenerated,
  GeneratedArtifacts,
  OpenApiImportOptions,
} from '@bimpu/compiler';
import { createHttpClient, http } from '@bimpu/http';
import type {
  HttpClient,
  HttpClientOptions,
  HttpOperationResult,
  HttpRawResult,
  HttpRequestOptions,
} from '@bimpu/http';
import { defineProject as coreProject } from '@bimpu/core';
import type { ProjectDefinition as CoreProjectDefinition } from '@bimpu/core';
import { defineHttpContract as contractDefinition } from '@bimpu/contracts';
import type {
  GetOperation as ContractGetOperation,
  HttpContract as ContractHttpContract,
  HttpInput,
  HttpMethod,
  HttpOperation,
  JsonValue,
  PortableContract,
  PortableHttpContract,
  PortableHttpOperation,
  PortableHttpParameter,
  PortableHttpResponse,
  PortableSchema,
  PortableSource,
} from '@bimpu/contracts';
import { defineProject, defineHttpContract } from 'bimpu';
import type { ProjectDefinition, GetOperation, HttpContract } from 'bimpu';
import type { HttpResponseParseError, HttpStatusError, HttpValidationError } from '@bimpu/http';
import type { StandardSchemaV1 } from '@standard-schema/spec';

type Equal<TActual, TExpected> = 0 extends 1 & TActual
  ? false
  : [TActual] extends [TExpected]
    ? [TExpected] extends [TActual]
      ? true
      : false
    : false;
type Assert<TValue extends true> = TValue;

const params: StandardSchemaV1<{ id: string }> = {
  '~standard': { version: 1, vendor: 'consumer', validate: () => ({ value: { id: '1' } }) },
};
const response: StandardSchemaV1<unknown, { name: string }> = {
  '~standard': { version: 1, vendor: 'consumer', validate: () => ({ value: { name: 'Ada' } }) },
};
const client = http.client({
  baseUrl: 'http://example.test/',
  contract: http.define({ user: { method: 'GET', path: '/:id', params, response } }),
});
const result = client.call('user', { id: '1' });
export type ResultIsExact = Assert<Equal<typeof result, Promise<{ name: string }>>>;
// @ts-expect-error input must match the declared schema
void client.call('user', { id: 1 });
// @ts-expect-error unknown operations are not callable
void client.call('missing', { id: '1' });
// @ts-expect-error required parameters cannot be omitted
void client.call('user');
const project = defineProject({ api: { kind: 'http' } });
export type KindIsLiteral = Assert<Equal<typeof project.services.api.kind, 'http'>>;
// @ts-expect-error project services are readonly
project.services = { api: { kind: 'http' } };

export type FacadeProjectMatchesCore = Assert<
  Equal<ProjectDefinition<{ api: string }>, CoreProjectDefinition<{ api: string }>>
>;
export type FacadeContractMatchesOwner = Assert<Equal<HttpContract, ContractHttpContract>>;
export type FacadeOperationMatchesOwner = Assert<Equal<GetOperation, ContractGetOperation>>;
export type ClientMatchesFactory = Assert<Equal<typeof client, HttpClient<typeof clientContract>>>;
const clientContract = contractDefinition({
  user: { method: 'GET', path: '/:id', params, response },
});
const options: HttpClientOptions<typeof clientContract> = {
  baseUrl: 'http://example.test/',
  contract: clientContract,
};
const request: HttpRequestOptions = { signal: new AbortController().signal };
const directClient = createHttpClient(options);
void directClient.call('user', { id: '1' }, request);
void coreProject({ api: 'http' });
void defineHttpContract(clientContract);
export type StatusResponse = Assert<Equal<HttpStatusError['response'], Response>>;
export type ParseResponse = Assert<Equal<HttpResponseParseError['response'], Response>>;
export type ValidationPhase = Assert<Equal<HttpValidationError['phase'], 'request' | 'response'>>;
export type SupportedHttpMethod = HttpMethod;
export type PortableExports =
  | HttpInput
  | HttpOperation
  | JsonValue
  | PortableContract
  | PortableHttpContract
  | PortableHttpOperation
  | PortableHttpParameter
  | PortableHttpResponse
  | PortableSchema
  | PortableSource
  | HttpOperationResult<typeof clientContract.user>
  | HttpRawResult;
export type CompilerFunctions =
  | typeof checkGenerated
  | typeof generateClient
  | typeof importOpenApi
  | typeof writeGenerated;
export type CompilerTypes = GeneratedArtifacts | OpenApiImportOptions;
