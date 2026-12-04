import type {
  checkGenerated,
  generateClient,
  importOpenApi,
  writeGenerated,
  GeneratedArtifacts,
  OpenApiImportOptions,
} from '@luqu/compiler';
import type {
  checkGenerated as codegenCheck,
  generateClient as codegenGenerate,
  writeGenerated as codegenWrite,
  GeneratedArtifacts as CodegenArtifacts,
  bundleSchemas,
  listKeys,
  mapKeys,
  scalarKeys,
  schemaKeys,
  generateOpenApi,
  generateProjectClients,
  GeneratedProjectClients,
} from '@luqu/codegen';
import type {
  ContractImporter,
  ImportDiagnostic,
  ImportResult,
  SourceAdapter,
  SourceAdapterDefinition,
  SourceContext,
  defineSourceAdapter,
} from '@luqu/discovery';
import type {
  parseRoutePattern,
  RoutePattern,
  httpMethods,
  DiscoveryMethod,
} from '@luqu/discovery';
import type { OperationSelection, validateSelections, sha256, treeDigest } from '@luqu/discovery';
import type { assembleHttpContract, ContractAssemblyError } from '@luqu/contracts';
import type { DiscoveredSchema, DiscoveredParameter, DiscoveredOperation } from '@luqu/contracts';
import type { validateHttpOperations, HttpOperationRules } from '@luqu/contracts';
import type {
  fiberSourceImporter,
  fiberSourceAdapter,
  FiberSourceConfig,
  resolveFiberAnalyzer,
  FiberSourceOptions,
  FiberSourceError,
} from '@luqu/discovery-go';
import type {
  expressSourceImporter,
  expressSourceAdapter,
  ExpressSourceConfig,
  ExpressSourceOptions,
  ExpressSourceError,
  fastifySourceImporter,
  fastifySourceAdapter,
  FastifySourceConfig,
  FastifySourceOptions,
  FastifySourceError,
} from '@luqu/discovery-ts';
import type { withEnvironment, ServiceProcess } from '@luqu/runtime';
import type { LuquProjects, project as vitestProject } from 'luqu/vitest';
import type { LuquConfig, LuquSources, defineTestConfig } from 'luqu';
import { createHttpClient, http } from '@luqu/http';
import type {
  HttpClient,
  HttpClientOptions,
  HttpOperationResult,
  HttpRawResult,
  HttpRequestOptions,
} from '@luqu/http';
import { defineProject as coreProject } from '@luqu/core';
import type { ProjectDefinition as CoreProjectDefinition } from '@luqu/core';
import { defineHttpContract as contractDefinition } from '@luqu/contracts';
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
} from '@luqu/contracts';
import { defineProject, defineHttpContract } from 'luqu';
import type { ProjectDefinition, GetOperation, HttpContract } from 'luqu';
import type { HttpResponseParseError, HttpStatusError, HttpValidationError } from '@luqu/http';
import type { StandardSchemaV1 } from '@standard-schema/spec';

type Equal<TActual, TExpected> = 0 extends 1 & TActual
  ? false
  : [TActual] extends [TExpected]
    ? [TExpected] extends [TActual]
      ? true
      : false
    : false;
type Assert<TValue extends true> = TValue;

declare module 'luqu' {
  interface LuquSources {
    readonly custom: { readonly endpoint: string };
  }
}

export type CustomSource = Assert<
  Equal<
    Extract<LuquConfig['projects'][string]['services'][string]['source'], { kind: 'custom' }>,
    { readonly kind: 'custom' } & { readonly endpoint: string }
  >
>;

export type DiscoveryHelpers = [
  [typeof parseRoutePattern, RoutePattern, typeof httpMethods, DiscoveryMethod],
  [OperationSelection, typeof validateSelections, typeof sha256, typeof treeDigest],
  [typeof assembleHttpContract, ContractAssemblyError, DiscoveredSchema],
  [DiscoveredParameter, DiscoveredOperation, typeof validateHttpOperations, HttpOperationRules],
];
export type TestConfiguration = Assert<Equal<Parameters<typeof defineTestConfig>[0], LuquConfig>>;
export type SourceAdapterExports = [
  LuquSources,
  SourceAdapter<PortableHttpContract>,
  SourceAdapterDefinition<unknown, PortableHttpContract>,
  SourceContext,
  typeof defineSourceAdapter,
  typeof fiberSourceAdapter,
  typeof expressSourceAdapter,
  typeof fastifySourceAdapter,
  FiberSourceConfig,
  ExpressSourceConfig,
  FastifySourceConfig,
];
export type ProjectDeclaration = Assert<
  Equal<Awaited<ReturnType<typeof generateProjectClients>>, GeneratedProjectClients>
>;
export type OpenApiEmitter = Assert<
  Equal<ReturnType<typeof generateOpenApi>, { readonly files: Readonly<Record<string, string>> }>
>;
export type FiberResolver = typeof resolveFiberAnalyzer;
export type FiberOptions = Assert<
  Equal<Parameters<typeof fiberSourceImporter.load>[0], FiberSourceOptions>
>;
export type ExpressOptions = Assert<
  Equal<Parameters<typeof expressSourceImporter.load>[0], ExpressSourceOptions>
>;
export type FastifyOptions = Assert<
  Equal<Parameters<typeof fastifySourceImporter.load>[0], FastifySourceOptions>
>;
export type RuntimeOptions = Assert<
  Equal<Parameters<typeof withEnvironment>[0], Readonly<Record<string, ServiceProcess>>>
>;
export type DiscoveryErrors = FiberSourceError | ExpressSourceError | FastifySourceError;
export type UnregisteredProjects = Assert<
  Equal<Parameters<typeof vitestProject>[0], keyof LuquProjects>
>;

export type CodegenPublicFunctions = [
  Assert<Equal<typeof codegenGenerate, typeof generateClient>>,
  Assert<Equal<typeof codegenCheck, typeof checkGenerated>>,
  Assert<Equal<typeof codegenWrite, typeof writeGenerated>>,
  Assert<Equal<CodegenArtifacts, GeneratedArtifacts>>,
];
export type DiscoveryResult = Assert<
  Equal<ImportResult<PortableHttpContract>['diagnostics'], readonly ImportDiagnostic[]>
>;
export type DiscoveryOptions = Assert<
  Equal<
    Parameters<ContractImporter<string, Promise<ImportResult<PortableHttpContract>>>['load']>[0],
    string
  >
>;
export type SchemaEntrypoint = [
  Parameters<typeof bundleSchemas>[0],
  typeof listKeys,
  typeof mapKeys,
  typeof scalarKeys,
  typeof schemaKeys,
];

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
