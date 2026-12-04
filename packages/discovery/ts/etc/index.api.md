# Public API: @luqu/discovery-ts

<!-- Changes require maintainer review. -->

## dist/frameworks/express/errors.d.ts

```text
import type ts from 'typescript';
export declare class ExpressSourceError extends Error {
    readonly code: string;
    readonly name = "ExpressSourceError";
    constructor(code: string, message: string, options?: ErrorOptions);
}
export declare function sourceError(code: string, node: ts.Node, message: string): ExpressSourceError;
```

## dist/frameworks/express/import.d.ts

```text
import type { PortableHttpContract } from '@luqu/contracts';
import type { ExpressSourceOptions } from './model.js';
export declare const expressSourceImporter: {
    id: string;
    version: string;
    sourceFormat: string;
    requiredCapabilities: string[];
    load: (options: ExpressSourceOptions) => Promise<{
        contract: PortableHttpContract;
        diagnostics: never[];
    }>;
};
export declare const expressSourceAdapter: import("@luqu/discovery").SourceAdapter<PortableHttpContract>;
```

## dist/frameworks/express/index.d.ts

```text
export { expressSourceAdapter, expressSourceImporter } from './import.js';
export type { ExpressSourceConfig, ExpressSourceOptions } from './model.js';
export { ExpressSourceError } from './errors.js';
```

## dist/frameworks/express/model.d.ts

```text
import type ts from 'typescript';
import type { JsonValue } from '@luqu/contracts';
export interface ExpressSourceOptions {
    readonly root: string;
    readonly entry: string;
    readonly operation: {
        readonly id: string;
        readonly path: string;
        readonly method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    };
}
export interface ExpressSourceConfig extends ExpressSourceOptions {
    readonly kind: 'express';
}
export interface ExpressProject {
    readonly root: string;
    readonly entry: ts.SourceFile;
    readonly files: readonly ts.SourceFile[];
    readonly checker: ts.TypeChecker;
}
export type ExpressHandler = ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression;
export interface ExpressRoute {
    readonly handler: ExpressHandler;
    readonly registration: ts.CallExpression;
    readonly jsonParser: boolean;
}
export interface ExpressSchema {
    readonly schema: JsonValue;
    readonly node: ts.Node;
}
export type ExpressResponse = ExpressSchema & {
    readonly status: number;
};
export interface ExpressWire {
    readonly body?: ExpressSchema;
    readonly query: readonly (ExpressSchema & {
        readonly name: string;
        readonly required: boolean;
        readonly array: boolean;
    })[];
    readonly responses: readonly ExpressResponse[];
}
```

## dist/frameworks/index.d.ts

```text
export { expressSourceAdapter, expressSourceImporter, ExpressSourceError } from './express/index.js';
export type { ExpressSourceConfig, ExpressSourceOptions } from './express/index.js';
```

## dist/index.d.ts

```text
export { expressSourceAdapter, expressSourceImporter, ExpressSourceError } from './frameworks/index.js';
export type { ExpressSourceConfig, ExpressSourceOptions } from './frameworks/index.js';
```
