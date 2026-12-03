import type { StandardSchemaV1 } from '@standard-schema/spec';

export class HttpValidationError extends Error {
  readonly phase: 'request' | 'response';
  readonly issues: readonly StandardSchemaV1.Issue[];

  constructor(phase: 'request' | 'response', issues: readonly StandardSchemaV1.Issue[]) {
    super(`HTTP ${phase} did not match its declared schema`);
    this.name = 'HttpValidationError';
    this.phase = phase;
    this.issues = issues;
  }
}

export class HttpStatusError extends Error {
  readonly response: Response;

  constructor(response: Response) {
    super(`HTTP request failed with status ${response.status}`);
    this.name = 'HttpStatusError';
    this.response = response;
  }
}

export class HttpResponseParseError extends Error {
  readonly response: Response;

  constructor(response: Response, cause: unknown) {
    super('HTTP response was not valid JSON', { cause });
    this.name = 'HttpResponseParseError';
    this.response = response;
  }
}
