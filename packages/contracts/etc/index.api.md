# Public API: @bimpu/contracts

<!-- Proposed baseline; changes require maintainer review. -->

## dist/http.d.ts

```text
import type { StandardSchemaV1 } from '@standard-schema/spec';
export interface GetOperation<TParams extends StandardSchemaV1 = StandardSchemaV1, TResponse extends StandardSchemaV1 = StandardSchemaV1> {
    readonly method: 'GET';
    readonly path: string;
    readonly params?: TParams;
    readonly response: TResponse;
}
export type HttpContract = Readonly<Record<string, GetOperation>>;
export declare function defineHttpContract<const TContract extends HttpContract>(contract: TContract): TContract;
```

## dist/index.d.ts

```text
export { defineHttpContract } from './http.js';
export type { GetOperation, HttpContract } from './http.js';
```
