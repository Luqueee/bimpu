import type { StandardSchemaV1 } from '@standard-schema/spec';

export interface GetOperation<
  TParams extends StandardSchemaV1 = StandardSchemaV1,
  TResponse extends StandardSchemaV1 = StandardSchemaV1,
> {
  readonly method: 'GET';
  readonly path: string;
  readonly params?: TParams;
  readonly response: TResponse;
}

export type HttpContract = Readonly<Record<string, GetOperation>>;

export function defineHttpContract<const TContract extends HttpContract>(
  contract: TContract,
): TContract {
  return contract;
}
