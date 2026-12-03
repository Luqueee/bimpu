import type { StandardSchemaV1 } from '@standard-schema/spec';

export type GetOperation<
  TParams extends StandardSchemaV1 | undefined = undefined,
  TResponse extends StandardSchemaV1 = StandardSchemaV1,
> = {
  readonly method: 'GET';
  readonly path: string;
  readonly response: TResponse;
  readonly responses?: Readonly<Record<number, StandardSchemaV1 | undefined>>;
} & (TParams extends StandardSchemaV1 ? { readonly params: TParams } : { readonly params?: never });

export type HttpContract = Readonly<Record<string, GetOperation<StandardSchemaV1 | undefined>>>;

export function defineHttpContract<const TContract extends HttpContract>(
  contract: TContract,
): TContract {
  return contract;
}
