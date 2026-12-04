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
export { resolveFiberAnalyzer } from './resolve-analyzer.js';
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

## dist/fiber/resolve-analyzer.d.ts

```text
/** Resolve the installed platform helper, or use an explicit absolute executable path. */
export declare function resolveFiberAnalyzer(analyzer?: string): string;
```

## dist/index.d.ts

```text
export { fiberSourceAdapter, fiberSourceImporter, FiberSourceError, resolveFiberAnalyzer, } from './fiber/index.js';
export type { FiberSourceConfig, FiberSourceOptions } from './fiber/index.js';
```
