export type JsonValue =
  | null
  | boolean
  | number
  | string
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

export interface PortableSource {
  readonly id: string;
  readonly sha256: string;
}

export interface PortableSchema {
  readonly id: string;
  readonly source: string;
  readonly pointer: string;
  readonly schema: JsonValue;
}

export interface PortableHttpParameter {
  readonly name: string;
  readonly in: 'path';
  readonly required: true;
  readonly schema: string;
}

export interface PortableHttpResponse {
  readonly status: number;
  readonly schema?: string;
}

export interface PortableHttpOperation {
  readonly id: string;
  readonly method: 'GET';
  readonly path: string;
  readonly parameters: readonly PortableHttpParameter[];
  readonly responses: readonly PortableHttpResponse[];
  readonly source: string;
  readonly pointer: string;
}

export interface PortableHttpContract {
  readonly version: 1;
  readonly protocol: 'http';
  readonly sources: readonly PortableSource[];
  readonly schemas: readonly PortableSchema[];
  readonly operations: readonly PortableHttpOperation[];
}
