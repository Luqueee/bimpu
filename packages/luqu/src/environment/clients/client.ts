import type { HttpContract } from '@luqu/contracts';
import type { DatabaseSchema, Resource } from '@luqu/runtime';
import { databaseClient } from './database';
import { httpClient } from './http';

/** What a binding can add next to the outputs of its resource. */
export interface ClientOptions {
  readonly contract?: HttpContract;
  readonly schema?: DatabaseSchema;
}

/** Builds the `client` the test receives for a resource, from its outputs and the resource itself. */
export type ClientFactory = (
  outputs: Readonly<Record<string, string>>,
  resource: Resource,
) => Promise<unknown>;

/** The client factory of a binding's options, if it asked for one. */
export function clientOf(options: ClientOptions | undefined): ClientFactory | undefined {
  if (options?.contract) return httpClient(options.contract);
  if (options?.schema) return databaseClient(options.schema);
  return undefined;
}
