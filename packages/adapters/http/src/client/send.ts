import type { HttpContract } from '@bimpu/contracts';
import { interpolatePath } from '../request';
import { validate } from '../validation';
import type { HttpRawResult, HttpRequestOptions } from './types';

function isHttpRequestOptions(value: unknown): value is HttpRequestOptions | undefined {
  return (
    value === undefined ||
    (typeof value === 'object' &&
      value !== null &&
      (!('signal' in value) ||
        value.signal === undefined ||
        (typeof value.signal === 'object' && value.signal !== null)))
  );
}

function requestValidation(
  operation: HttpContract[string],
  options: HttpRequestOptions | undefined,
): HttpRawResult['requestValidation'] {
  if (operation.params === undefined) return 'not-applicable';
  return options?.validateRequest === false ? 'skipped' : 'valid';
}

export function createRequestSender(
  contract: HttpContract | undefined,
  get: (path: string, options?: HttpRequestOptions) => Promise<Response>,
) {
  return async function send(
    name: string,
    inputOrOptions?: unknown,
    maybeOptions?: HttpRequestOptions,
  ) {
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
        : requestOptions?.validateRequest === false
          ? inputOrOptions
          : await validate(operation.params, inputOrOptions, 'request');
    const response = await get(interpolatePath(operation.path, params), requestOptions);
    const validation = requestValidation(operation, requestOptions);
    return { operation, response, requestValidation: validation };
  };
}
