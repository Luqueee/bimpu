# Public API: @luqu/contracts

<!-- Changes require maintainer review. -->

## dist/assembly/assemble.d.ts

```text
import type { PortableHttpContract } from '../http/index.js';
import type { DiscoveredOperation } from './model.js';
export declare function assembleHttpContract(input: {
    readonly sources: readonly {
        readonly file: string;
        readonly sha256: string;
    }[];
    readonly operations: readonly DiscoveredOperation[];
}): PortableHttpContract;
```

## dist/assembly/index.d.ts

```text
export { assembleHttpContract } from './assemble.js';
export { ContractAssemblyError } from './model.js';
export type { DiscoveredSchema, DiscoveredParameter, DiscoveredOperation } from './model.js';
export { validateHttpOperations } from './validate.js';
export type { HttpOperationRules } from './validate.js';
```

## dist/assembly/model.d.ts

```text
import type { JsonValue } from '../json-schema/index.js';
export interface DiscoveredSchema {
    readonly file: string;
    readonly pointer: string;
    readonly schema: JsonValue;
}
export interface DiscoveredParameter extends DiscoveredSchema {
    readonly name: string;
    readonly in: 'path' | 'query' | 'header';
    readonly required: boolean;
    readonly style?: 'form';
    readonly explode?: true;
}
export interface DiscoveredOperation {
    readonly id: string;
    readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    readonly path: string;
    readonly file: string;
    readonly pointer: string;
    readonly parameters: readonly DiscoveredParameter[];
    readonly body?: DiscoveredSchema;
    readonly responses: readonly (DiscoveredSchema & {
        readonly status: number;
    })[];
}
export declare class ContractAssemblyError extends Error {
    readonly operation: string | undefined;
    readonly name = "ContractAssemblyError";
    constructor(message: string, operation: string | undefined);
}
```

## dist/assembly/validate.d.ts

```text
import type { PortableHttpOperation } from '../http/index.js';
export interface HttpOperationRules {
    /**
     * ADR 0006 rules (default): response statuses 200 to 599 and no request body on DELETE.
     * `false` accepts what importers may emit: statuses 100 to 599 and DELETE bodies.
     */
    readonly strict?: boolean;
}
/** Check the invariants every portable HTTP operation must hold, whoever produced it. */
export declare function validateHttpOperations(operations: readonly PortableHttpOperation[], { strict }?: HttpOperationRules): void;
```

## dist/http/define.d.ts

```text
import type { StandardSchemaV1 } from '@standard-schema/spec';
export type GetOperation<TParams extends StandardSchemaV1 | undefined = undefined, TResponse extends StandardSchemaV1 = StandardSchemaV1> = {
    readonly method: 'GET';
    readonly path: string;
    readonly response: TResponse;
    readonly responses?: Readonly<Record<number, StandardSchemaV1 | undefined>>;
} & (TParams extends StandardSchemaV1 ? {
    readonly params: TParams;
} : {
    readonly params?: never;
});
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export interface HttpInput {
    readonly path?: StandardSchemaV1;
    readonly query?: StandardSchemaV1;
    readonly headers?: StandardSchemaV1;
    readonly body?: StandardSchemaV1;
}
export type HttpOperation = {
    readonly method: HttpMethod;
    readonly path: string;
} & ({
    readonly response: StandardSchemaV1;
    readonly responses?: Readonly<Record<number, StandardSchemaV1 | undefined>>;
} | {
    readonly response?: StandardSchemaV1 | undefined;
    readonly responses: Readonly<Record<number, StandardSchemaV1 | undefined>>;
}) & ({
    readonly params?: StandardSchemaV1;
    readonly input?: never;
} | {
    readonly input: HttpInput;
    readonly params?: never;
});
export type HttpContract = Readonly<Record<string, HttpOperation>>;
export declare function defineHttpContract<const TContract extends HttpContract>(contract: TContract): TContract;
```

## dist/http/index.d.ts

```text
export { defineHttpContract } from './define.js';
export type { GetOperation, HttpContract, HttpInput, HttpMethod, HttpOperation } from './define.js';
export type { PortableHttpContract, PortableHttpOperation, PortableHttpParameter, PortableHttpResponse, } from './model.js';
```

## dist/http/model.d.ts

```text
import type { PortableContract } from '../portable/index.js';
import type { PortableSchema } from '../json-schema/index.js';
export interface PortableHttpParameter {
    readonly name: string;
    readonly in: 'path' | 'query' | 'header';
    readonly required: boolean;
    readonly schema: string;
    readonly style?: 'form';
    readonly explode?: true;
}
export interface PortableHttpResponse {
    readonly status: number;
    readonly schema?: string;
}
export interface PortableHttpOperation {
    readonly id: string;
    readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    readonly path: string;
    readonly parameters: readonly PortableHttpParameter[];
    readonly responses: readonly PortableHttpResponse[];
    readonly requestBody?: {
        readonly required: boolean;
        readonly schema: string;
    };
    readonly source: string;
    readonly pointer: string;
}
export interface PortableHttpContract extends PortableContract<'http'> {
    readonly version: 1;
    readonly schemas: readonly PortableSchema[];
    readonly operations: readonly PortableHttpOperation[];
}
```

## dist/index.d.ts

```text
export { defineHttpContract } from './http/index.js';
export type { GetOperation, HttpContract, HttpInput, HttpMethod, HttpOperation } from './http/index.js';
export type { PortableHttpContract, PortableHttpOperation, PortableHttpParameter, PortableHttpResponse, } from './http/index.js';
export type { JsonValue, PortableSchema } from './json-schema/index.js';
export type { PortableContract, PortableSource } from './portable/index.js';
export { assembleHttpContract, ContractAssemblyError, validateHttpOperations } from './assembly/index.js';
export type { DiscoveredSchema, DiscoveredParameter, DiscoveredOperation, HttpOperationRules, } from './assembly/index.js';
```

## dist/json-schema/index.d.ts

```text
export type { JsonValue, PortableSchema } from './model.js';
```

## dist/json-schema/model.d.ts

```text
export type JsonValue = null | boolean | number | string | readonly JsonValue[] | {
    readonly [key: string]: JsonValue;
};
export interface PortableSchema {
    readonly id: string;
    readonly source: string;
    readonly pointer: string;
    readonly schema: JsonValue;
}
```

## dist/portable/index.d.ts

```text
export type { PortableContract, PortableSource } from './model.js';
```

## dist/portable/model.d.ts

```text
export interface PortableSource {
    readonly id: string;
    readonly sha256: string;
}
export interface PortableContract<TProtocol extends string = string> {
    readonly version: number;
    readonly protocol: TProtocol;
    readonly sources: readonly PortableSource[];
}
```
