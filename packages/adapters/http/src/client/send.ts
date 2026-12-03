import { Effect } from 'effect';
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
  return function send(name: string, inputOrOptions?: unknown, maybeOptions?: HttpRequestOptions) {
    return Effect.gen(function* () {
      const { operation, requestOptions } = yield* Effect.try({
        try: () => {
          const found = contract?.[name];
          if (found === undefined) throw new TypeError(`Unknown HTTP operation: ${name}`);
          const options =
            found.params === undefined
              ? isHttpRequestOptions(inputOrOptions)
                ? inputOrOptions
                : undefined
              : maybeOptions;
          return { operation: found, requestOptions: options };
        },
        catch: (error) => error,
      });
      const schema = operation.params;
      const params =
        schema === undefined
          ? undefined
          : requestOptions?.validateRequest === false
            ? inputOrOptions
            : yield* Effect.tryPromise({
                try: () => validate(schema, inputOrOptions, 'request'),
                catch: (error) => error,
              });
      const response = yield* Effect.tryPromise({
        try: () => get(interpolatePath(operation.path, params), requestOptions),
        catch: (error) => error,
      });
      return {
        operation,
        response,
        requestValidation: requestValidation(operation, requestOptions),
      };
    });
  };
}
