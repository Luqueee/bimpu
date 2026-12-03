import type { StandardSchemaV1 } from '@standard-schema/spec';
import type { HttpContract } from '@bimpu/contracts';
import { HttpResponseParseError, HttpStatusError, HttpValidationError } from './errors';

export interface HttpClientOptions<TContract extends HttpContract = HttpContract> {
  readonly baseUrl: string;
  readonly contract?: TContract;
  readonly fetch?: typeof globalThis.fetch;
}

export interface HttpRequestOptions {
  readonly signal?: AbortSignal;
}

type ParamsInput<TOperation> = TOperation extends {
  readonly params: infer TSchema extends StandardSchemaV1;
}
  ? StandardSchemaV1.InferInput<TSchema>
  : never;
type OperationOutput<TOperation> = TOperation extends {
  readonly response: infer TSchema extends StandardSchemaV1;
}
  ? StandardSchemaV1.InferOutput<TSchema>
  : never;
type OperationArguments<TOperation> = TOperation extends { readonly params: StandardSchemaV1 }
  ? [input: ParamsInput<TOperation>, options?: HttpRequestOptions]
  : [options?: HttpRequestOptions];

export interface HttpClient<TContract extends HttpContract = HttpContract> {
  readonly get: (path: string, options?: HttpRequestOptions) => Promise<Response>;
  readonly call: <TKey extends keyof TContract & string>(
    name: TKey,
    ...args: OperationArguments<TContract[TKey]>
  ) => Promise<OperationOutput<TContract[TKey]>>;
}

async function validate<TSchema extends StandardSchemaV1>(
  schema: TSchema,
  value: unknown,
  phase: 'request' | 'response',
): Promise<StandardSchemaV1.InferOutput<TSchema>> {
  const result = await schema['~standard'].validate(value);
  if (result.issues) throw new HttpValidationError(phase, result.issues);
  return result.value;
}

function isHttpRequestOptions(value: unknown): value is HttpRequestOptions | undefined {
  return (
    value === undefined ||
    (typeof value === 'object' &&
      value !== null &&
      (!('signal' in value) || value.signal === undefined || value.signal instanceof AbortSignal))
  );
}

function interpolatePath(path: string, params: unknown): string {
  return path.replace(/:([A-Za-z0-9_]+)/g, (_match, key: string) => {
    if (typeof params !== 'object' || params === null || !Object.hasOwn(params, key)) {
      throw new TypeError(`Missing HTTP path parameter: ${key}`);
    }
    return encodeURIComponent(String(Reflect.get(params, key)));
  });
}

async function readJson(response: Response): Promise<unknown> {
  const rawResponse = response.clone();
  try {
    return await response.json();
  } catch (cause) {
    throw new HttpResponseParseError(rawResponse, cause);
  }
}

export function createHttpClient<const TContract extends HttpContract = Record<string, never>>(
  options: HttpClientOptions<TContract>,
): HttpClient<TContract> {
  const baseUrl = new URL(options.baseUrl);
  const fetcher = options.fetch ?? globalThis.fetch;
  const contract = options.contract;

  const get = (path: string, requestOptions?: HttpRequestOptions): Promise<Response> => {
    const url = new URL(path.replace(/^\//, ''), baseUrl);
    return fetcher(url, { method: 'GET', signal: requestOptions?.signal ?? null });
  };

  function call<TKey extends keyof TContract & string>(
    name: TKey,
    ...args: OperationArguments<TContract[TKey]>
  ): Promise<OperationOutput<TContract[TKey]>>;
  async function call(
    name: string,
    inputOrOptions?: unknown,
    maybeOptions?: HttpRequestOptions,
  ): Promise<unknown> {
    const operation = contract?.[name];
    if (operation === undefined) throw new TypeError(`Unknown HTTP operation: ${name}`);
    const requestOptions =
      operation.params === undefined
        ? isHttpRequestOptions(inputOrOptions)
          ? inputOrOptions
          : undefined
        : maybeOptions;
    const params =
      operation.params === undefined
        ? undefined
        : await validate(operation.params, inputOrOptions, 'request');
    const response = await get(interpolatePath(operation.path, params), requestOptions);
    if (!response.ok) throw new HttpStatusError(response);
    const body = await readJson(response);
    return validate(operation.response, body, 'response');
  }

  return { get, call };
}
