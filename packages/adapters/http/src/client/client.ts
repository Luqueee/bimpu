import type { HttpContract } from '@bimpu/contracts';
import { createCall, createRaw, createResult } from './operations';
import { createRequestSender } from './send';
import type { HttpClient, HttpClientOptions, HttpRequestOptions } from './types';
export type {
  HttpClient,
  HttpClientOptions,
  HttpRequestOptions,
  HttpOperationResult,
  HttpRawResult,
} from './types';

export function createHttpClient<const TContract extends HttpContract = Record<string, never>>(
  options: HttpClientOptions<TContract>,
): HttpClient<TContract> {
  const baseUrl = new URL(options.baseUrl);
  if (!baseUrl.pathname.endsWith('/')) baseUrl.pathname += '/';
  const fetcher = options.fetch ?? globalThis.fetch;

  const get = (path: string, requestOptions?: HttpRequestOptions): Promise<Response> => {
    const url = new URL(path.replace(/^\//, ''), baseUrl);
    return fetcher(url, { method: 'GET', signal: requestOptions?.signal ?? null });
  };

  const send = createRequestSender(options.contract, get);
  const call = createCall<TContract>(send);
  const result = createResult<TContract>(send);
  const raw = createRaw(send);
  return { get, call, result, raw };
}
