# Public API: @luqu/discovery-go

<!-- Changes require maintainer review. -->

## dist/fiber/errors.d.ts

```text
export declare class FiberSourceError extends Error {
    readonly code: string;
    readonly name = "FiberSourceError";
    constructor(code: string, message: string, options?: ErrorOptions);
}
```

## dist/fiber/import.d.ts

```text
import type { PortableHttpContract } from '@luqu/contracts';
import type { FiberSourceOptions } from './model.js';
export declare const fiberSourceImporter: {
    id: string;
    version: string;
    sourceFormat: string;
    requiredCapabilities: string[];
    load: (options: FiberSourceOptions) => Promise<{
        contract: PortableHttpContract;
        diagnostics: never[];
    }>;
};
export declare const fiberSourceAdapter: import("@luqu/discovery").SourceAdapter<PortableHttpContract>;
```

## dist/fiber/index.d.ts

```text
export { fiberSourceAdapter, fiberSourceImporter } from './import.js';
export type { FiberSourceConfig, FiberSourceOptions } from './model.js';
export { FiberSourceError } from './errors.js';
```

## dist/fiber/model.d.ts

```text
import type { DiscoveryMethod } from '@luqu/discovery';
export interface FiberSourceOptions {
    readonly root: string;
    readonly analyzer?: string;
    readonly operations: readonly {
        readonly id: string;
        readonly path: string;
        readonly method?: DiscoveryMethod;
    }[];
}
export interface FiberSourceConfig extends FiberSourceOptions {
    readonly kind: 'fiber';
}
```

## dist/gin/errors.d.ts

```text
export declare class GinSourceError extends Error {
    readonly code: string;
    readonly name = "GinSourceError";
    constructor(code: string, message: string, options?: ErrorOptions);
}
```

## dist/gin/import.d.ts

```text
import type { PortableHttpContract } from '@luqu/contracts';
import type { GinSourceOptions } from './model.js';
export declare const ginSourceImporter: {
    id: string;
    version: string;
    sourceFormat: string;
    requiredCapabilities: string[];
    load: (options: GinSourceOptions) => Promise<{
        contract: PortableHttpContract;
        diagnostics: never[];
    }>;
};
export declare const ginSourceAdapter: import("@luqu/discovery").SourceAdapter<PortableHttpContract>;
```

## dist/gin/index.d.ts

```text
export { ginSourceAdapter, ginSourceImporter } from './import.js';
export type { GinSourceConfig, GinSourceOptions } from './model.js';
export { GinSourceError } from './errors.js';
```

## dist/gin/model.d.ts

```text
import type { DiscoveryMethod } from '@luqu/discovery';
export interface GinSourceOptions {
    readonly root: string;
    readonly analyzer?: string;
    readonly operations: readonly {
        readonly id: string;
        readonly path: string;
        readonly method?: DiscoveryMethod;
    }[];
}
export interface GinSourceConfig extends GinSourceOptions {
    readonly kind: 'gin';
}
```

## dist/helper/cache/fingerprint.d.ts

```text
import type { GoSourceOptions } from '../model.js';
export declare function goFingerprint(input: GoSourceOptions, cwd: string): Promise<string | undefined>;
```

## dist/helper/index.d.ts

```text
export type { GoSourceOptions } from './model.js';
export type { GoLocation, GoReport } from './report.js';
export { decodeReport } from './report.js';
export { portableContract } from './portable.js';
export { resolveGoAnalyzer } from './resolve-analyzer.js';
export { runAnalyzer } from './run-analyzer.js';
export { validateOptions, validateReport } from './validate.js';
export { goFingerprint } from './cache/fingerprint.js';
```

## dist/helper/model.d.ts

```text
import type { DiscoveryMethod } from '@luqu/discovery';
export interface GoSourceOptions {
    readonly root: string;
    readonly analyzer?: string;
    readonly operations: readonly {
        readonly id: string;
        readonly path: string;
        readonly method?: DiscoveryMethod;
    }[];
}
```

## dist/helper/portable.d.ts

```text
import { ContractAssemblyError } from '@luqu/contracts';
import type { PortableHttpContract } from '@luqu/contracts';
import type { GoReport } from './report.js';
export declare function portableContract(report: GoReport, prefix: string, makeError: (error: ContractAssemblyError) => Error): PortableHttpContract;
```

## dist/helper/report.d.ts

```text
import { Schema } from 'effect';
declare const location: Schema.Struct<{
    readonly file: Schema.String;
    readonly offset: Schema.Number;
}>;
declare const report: Schema.Struct<{
    readonly version: Schema.Literal<3>;
    readonly sources: Schema.$Array<Schema.Struct<{
        readonly path: Schema.String;
        readonly sha256: Schema.String;
    }>>;
    readonly operations: Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly method: Schema.Literals<readonly ["GET", "POST", "PUT", "PATCH", "DELETE"]>;
        readonly path: Schema.String;
        readonly route: Schema.Struct<{
            readonly file: Schema.String;
            readonly offset: Schema.Number;
        }>;
        readonly params: Schema.optional<Schema.$Array<Schema.Struct<{
            readonly name: Schema.String;
            readonly at: Schema.Struct<{
                readonly file: Schema.String;
                readonly offset: Schema.Number;
            }>;
        }>>>;
        readonly query: Schema.optional<Schema.$Array<Schema.Struct<{
            readonly name: Schema.String;
            readonly at: Schema.Struct<{
                readonly file: Schema.String;
                readonly offset: Schema.Number;
            }>;
            readonly required: Schema.Boolean;
        }>>>;
        readonly body: Schema.optional<Schema.Struct<{
            readonly at: Schema.Struct<{
                readonly file: Schema.String;
                readonly offset: Schema.Number;
            }>;
            readonly schema: Schema.Codec<Schema.Json, Schema.Json, never, never>;
        }>>;
        readonly headers: Schema.optional<Schema.$Array<Schema.Struct<{
            readonly name: Schema.String;
            readonly at: Schema.Struct<{
                readonly file: Schema.String;
                readonly offset: Schema.Number;
            }>;
            readonly required: Schema.Boolean;
        }>>>;
        readonly responses: Schema.$Array<Schema.Struct<{
            readonly status: Schema.Number;
            readonly at: Schema.Struct<{
                readonly file: Schema.String;
                readonly offset: Schema.Number;
            }>;
            readonly schema: Schema.Codec<Schema.Json, Schema.Json, never, never>;
        }>>;
    }>>;
}>;
export type GoReport = typeof report.Type;
export type GoLocation = typeof location.Type;
export declare const decodeReport: (input: unknown, options?: import("effect/SchemaAST").ParseOptions) => {
    readonly version: 3;
    readonly sources: readonly {
        readonly path: string;
        readonly sha256: string;
    }[];
    readonly operations: readonly {
        readonly method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
        readonly path: string;
        readonly responses: readonly {
            readonly status: number;
            readonly at: {
                readonly file: string;
                readonly offset: number;
            };
            readonly schema: Schema.Json;
        }[];
        readonly id: string;
        readonly route: {
            readonly file: string;
            readonly offset: number;
        };
        readonly params?: readonly {
            readonly name: string;
            readonly at: {
                readonly file: string;
                readonly offset: number;
            };
        }[] | undefined;
        readonly query?: readonly {
            readonly name: string;
            readonly at: {
                readonly file: string;
                readonly offset: number;
            };
            readonly required: boolean;
        }[] | undefined;
        readonly body?: {
            readonly at: {
                readonly file: string;
                readonly offset: number;
            };
            readonly schema: Schema.Json;
        } | undefined;
        readonly headers?: readonly {
            readonly name: string;
            readonly at: {
                readonly file: string;
                readonly offset: number;
            };
            readonly required: boolean;
        }[] | undefined;
    }[];
};
export {};
```

## dist/helper/resolve-analyzer.d.ts

```text
/** Resolve the installed platform helper, or use an explicit absolute executable path. */
export declare function resolveGoAnalyzer(analyzer?: string): string;
```

## dist/helper/run-analyzer.d.ts

```text
import type { GoSourceOptions } from './model.js';
export declare function runAnalyzer(framework: string, input: GoSourceOptions, signal: AbortSignal, makeError: (message: string, cause: unknown) => Error): Promise<string>;
```

## dist/helper/validate.d.ts

```text
import type { GoSourceOptions } from './model.js';
import type { GoReport } from './report.js';
export declare function validateOptions(input: GoSourceOptions): void;
export declare function validateReport(report: GoReport, input: GoSourceOptions): void;
```

## dist/index.d.ts

```text
export { fiberSourceAdapter, fiberSourceImporter, FiberSourceError } from './fiber/index.js';
export { ginSourceAdapter, ginSourceImporter, GinSourceError } from './gin/index.js';
export { resolveGoAnalyzer } from './helper/index.js';
export type { FiberSourceConfig, FiberSourceOptions } from './fiber/index.js';
export type { GinSourceConfig, GinSourceOptions } from './gin/index.js';
```
