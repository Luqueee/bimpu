import type { StandardSchemaV1 } from '@standard-schema/spec';
import type { HttpContract } from '@bimpu/contracts';
import type { HttpStatusError } from './errors';
import type { HttpResponseParseError } from '../response';
import type { HttpValidationError } from '../validation';

export interface HttpClientOptions<TContract extends HttpContract = HttpContract> {
  readonly baseUrl: string;
  readonly contract?: TContract;
  readonly fetch?: typeof globalThis.fetch;
}

export interface HttpRequestOptions {
  readonly signal?: AbortSignal;
  readonly validateRequest?: boolean;
}

type ParamsInput<TOperation> = TOperation extends {
  readonly params: infer TSchema extends StandardSchemaV1;
}
  ? StandardSchemaV1.InferInput<TSchema>
  : never;
export type OperationOutput<TOperation> = TOperation extends {
  readonly responses: infer TResponses;
}
  ? {
      [TStatus in keyof TResponses]: StatusNumber<TStatus> extends infer N extends number
        ? `${N}` extends `2${string}`
          ? SchemaOutput<TResponses[TStatus]>
          : never
        : never;
    }[keyof TResponses]
  : TOperation extends { readonly response: infer TSchema extends StandardSchemaV1 }
    ? StandardSchemaV1.InferOutput<TSchema>
    : never;
export type OperationArguments<TOperation> = [TOperation] extends [
  { readonly params: StandardSchemaV1 },
]
  ? [input: ParamsInput<TOperation>, options?: HttpRequestOptions]
  : 'params' extends keyof TOperation
    ? [TOperation] extends [{ readonly params?: never }]
      ? [options?: HttpRequestOptions]
      : [input: never]
    : [options?: HttpRequestOptions];

type SchemaOutput<TSchema> = TSchema extends StandardSchemaV1
  ? StandardSchemaV1.InferOutput<TSchema>
  : undefined;
type StatusNumber<TStatus> = TStatus extends number
  ? TStatus
  : TStatus extends `${infer N extends number}`
    ? N
    : never;
type HttpResponseEvidence = {
  /** Declared response bodies are consumed; use body to inspect their captured text. */
  readonly response: Response;
  /** Undefined when no body was read, including a failed or oversized read. */
  readonly body: string | undefined;
};
type StatusResult<TStatus, TSchema> =
  StatusNumber<TStatus> extends infer N extends number
    ? `${N}` extends `2${string}`
      ? {
          readonly ok: true;
          readonly status: N;
          readonly data: SchemaOutput<TSchema>;
        } & HttpResponseEvidence
      : {
          readonly ok: false;
          readonly status: N;
          readonly data: SchemaOutput<TSchema>;
        } & HttpResponseEvidence
    : never;
export type HttpOperationResult<TOperation> = TOperation extends {
  readonly responses: infer TResponses;
}
  ? { [TStatus in keyof TResponses]: StatusResult<TStatus, TResponses[TStatus]> }[keyof TResponses]
  : (
      | { readonly ok: true; readonly status: number; readonly data: OperationOutput<TOperation> }
      | { readonly ok: false; readonly status: number; readonly data: undefined }
    ) &
      HttpResponseEvidence;

export type HttpRawResult = HttpResponseEvidence & {
  readonly requestValidation: 'valid' | 'skipped' | 'not-applicable';
  readonly responseValidation:
    | { readonly ok: true; readonly data: unknown }
    | {
        readonly ok: false;
        readonly error: HttpValidationError | HttpResponseParseError | HttpStatusError;
      };
};

export interface HttpClient<TContract extends HttpContract = HttpContract> {
  readonly get: (path: string, options?: HttpRequestOptions) => Promise<Response>;
  readonly call: <TKey extends keyof TContract & string>(
    name: TKey,
    ...args: OperationArguments<TContract[TKey]>
  ) => Promise<OperationOutput<TContract[TKey]>>;
  readonly result: <TKey extends keyof TContract & string>(
    name: TKey,
    ...args: OperationArguments<TContract[TKey]>
  ) => Promise<HttpOperationResult<TContract[TKey]>>;
  readonly raw: <TKey extends keyof TContract & string>(
    name: TKey,
    ...args: OperationArguments<TContract[TKey]>
  ) => Promise<HttpRawResult>;
}
