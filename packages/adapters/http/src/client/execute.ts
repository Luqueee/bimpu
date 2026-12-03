import type { HttpContract } from '@bimpu/contracts';
import { HttpStatusError } from './errors';
import { HttpResponseParseError, readResponseBody, validateResponseBody } from '../response';
import { HttpValidationError } from '../validation';
import type { HttpRawResult, HttpRequestOptions } from './types';

export type Send = (
  name: string,
  inputOrOptions?: unknown,
  maybeOptions?: HttpRequestOptions,
) => Promise<{
  operation: HttpContract[string];
  response: Response;
  requestValidation: HttpRawResult['requestValidation'];
}>;

function isResponseError(
  error: unknown,
): error is HttpValidationError | HttpResponseParseError | HttpStatusError {
  return (
    error instanceof HttpValidationError ||
    error instanceof HttpResponseParseError ||
    error instanceof HttpStatusError
  );
}

export async function executeRequest(
  send: Send,
  name: string,
  inputOrOptions?: unknown,
  maybeOptions?: HttpRequestOptions,
): Promise<HttpRawResult & { readonly declared: boolean }> {
  const { operation, response, requestValidation } = await send(name, inputOrOptions, maybeOptions);
  const declared = operation.responses !== undefined;
  let body: string | undefined;
  try {
    if (operation.responses !== undefined && !Object.hasOwn(operation.responses, response.status))
      throw new HttpStatusError(response);
    if (!declared && !response.ok) throw new HttpStatusError(response);
    const schema = declared ? operation.responses?.[response.status] : operation.response;
    body = await readResponseBody(response, declared);
    const data = await validateResponseBody(response, body, schema, declared);
    return {
      response,
      body,
      requestValidation,
      responseValidation: { ok: true, data },
      declared,
    };
  } catch (error) {
    if (isResponseError(error)) {
      return {
        response,
        body,
        requestValidation,
        responseValidation: { ok: false, error },
        declared,
      };
    }
    throw error;
  }
}
