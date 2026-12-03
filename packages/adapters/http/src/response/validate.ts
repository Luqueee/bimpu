import type { StandardSchemaV1 } from '@standard-schema/spec';
import { HttpResponseParseError } from './errors';
import { HttpValidationError, validate } from '../validation';

const MAX_RESPONSE_BYTES = 1024 * 1024;

export async function readResponseBody(response: Response, limited: boolean): Promise<string> {
  const source = limited ? response : response.clone();
  if (source.body === null) return '';
  const reader = source.body.getReader();
  const decoder = new TextDecoder();
  let body = '';
  let size = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) return body + decoder.decode();
      size += chunk.value.byteLength;
      if (limited && size > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new HttpValidationError('response', [
          { message: 'Response body exceeds 1048576 bytes' },
        ]);
      }
      body += decoder.decode(chunk.value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

function checkJsonMediaType(response: Response): void {
  const mediaType = response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (
    mediaType !== 'application/json' &&
    !(mediaType?.startsWith('application/') && mediaType.endsWith('+json'))
  ) {
    throw new HttpValidationError('response', [
      { message: 'Expected a JSON response content type' },
    ]);
  }
}

export async function validateResponseBody(
  response: Response,
  body: string,
  schema: StandardSchemaV1 | undefined,
  declared: boolean,
): Promise<unknown> {
  if (declared && schema !== undefined) checkJsonMediaType(response);
  if (schema === undefined) {
    if (body !== '')
      throw new HttpValidationError('response', [{ message: 'Expected an empty response body' }]);
    return undefined;
  }
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch (cause) {
    if (cause instanceof SyntaxError) throw new HttpResponseParseError(response, cause);
    throw cause;
  }
  return validate(schema, value, 'response');
}
