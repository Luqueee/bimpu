# Public API: @luqu/discovery

<!-- Changes require maintainer review. -->

## dist/adapter/define.d.ts

```text
import type { SourceAdapter, SourceAdapterDefinition } from './model.js';
export declare function defineSourceAdapter<TOptions, TContract>(definition: SourceAdapterDefinition<TOptions, TContract>): SourceAdapter<TContract>;
```

## dist/adapter/index.d.ts

```text
export { defineSourceAdapter } from './define.js';
export type { SourceAdapter, SourceAdapterDefinition, SourceContext } from './model.js';
```

## dist/adapter/model.d.ts

```text
import type { ImportResult } from '../importer/index.js';
export interface SourceContext {
    /** Directory of the Luqu configuration; relative paths in a source resolve against it. */
    readonly cwd: string;
    readonly signal: AbortSignal;
}
/**
 * A framework or format that can turn a configured source into a contract.
 * `source` is the raw `source` object of a service in the configuration, `kind` included.
 */
export interface SourceAdapter<TContract> {
    readonly kind: string;
    /** Changing the version invalidates every cached discovery of this adapter. */
    readonly version: string;
    readonly discover: (source: unknown, context: SourceContext) => Promise<ImportResult<TContract>>;
    /**
     * Digest of everything the discovery result depends on (sources, toolchain, adapter code).
     * Returns `undefined` when the inputs cannot be fingerprinted safely, which disables caching.
     */
    readonly fingerprint: (source: unknown, context: SourceContext) => Promise<string | undefined>;
}
export interface SourceAdapterDefinition<TOptions, TContract> {
    readonly kind: string;
    readonly version: string;
    /** Validates and normalises the raw source; throws with an actionable message. */
    readonly decode: (source: unknown) => TOptions;
    readonly discover: (options: TOptions, context: SourceContext) => Promise<ImportResult<TContract>>;
    readonly fingerprint: (options: TOptions, context: SourceContext) => Promise<string | undefined>;
}
```

## dist/fingerprint/index.d.ts

```text
export { sha256, treeDigest } from './tree.js';
```

## dist/fingerprint/tree.d.ts

```text
export declare function sha256(value: string | Uint8Array): string;
export declare function treeDigest(path: string, options?: {
    readonly sourceFilter?: RegExp;
    readonly inspectSource?: (name: string, text: string) => void;
}): Promise<string>;
```

## dist/importer/index.d.ts

```text
export type { ContractImporter, ImportDiagnostic, ImportResult } from './model.js';
```

## dist/importer/model.d.ts

```text
export interface ImportDiagnostic {
    readonly code: string;
    readonly message: string;
    readonly source?: string;
    readonly pointer?: string;
}
export interface ImportResult<TContract> {
    readonly contract: TContract;
    readonly diagnostics: readonly ImportDiagnostic[];
}
export interface ContractImporter<TOptions, TResult> {
    readonly id: string;
    readonly version: string;
    readonly sourceFormat: string;
    readonly requiredCapabilities: readonly string[];
    readonly load: (options: TOptions) => TResult;
}
```

## dist/index.d.ts

```text
export { defineSourceAdapter } from './adapter/index.js';
export type { SourceAdapter, SourceAdapterDefinition, SourceContext } from './adapter/index.js';
export type { ContractImporter, ImportDiagnostic, ImportResult } from './importer/index.js';
export { parseRoutePattern } from './route/index.js';
export type { RoutePattern } from './route/index.js';
export { httpMethods, validateSelections } from './selection/index.js';
export type { DiscoveryMethod, OperationSelection } from './selection/index.js';
export { sha256, treeDigest } from './fingerprint/index.js';
```

## dist/route/index.d.ts

```text
export { parseRoutePattern } from './parse.js';
export type { RoutePattern } from './parse.js';
```

## dist/route/parse.d.ts

```text
export interface RoutePattern {
    readonly params: readonly string[];
    readonly template: string;
}
export declare function parseRoutePattern(pattern: string, options?: {
    readonly trailingSlash?: boolean;
}): RoutePattern | undefined;
```

## dist/selection/index.d.ts

```text
export { httpMethods, validateSelections } from './validate.js';
export type { DiscoveryMethod, OperationSelection } from './validate.js';
```

## dist/selection/validate.d.ts

```text
export declare const httpMethods: readonly ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
export type DiscoveryMethod = (typeof httpMethods)[number];
export interface OperationSelection {
    readonly id: string;
    readonly path: string;
    readonly method?: DiscoveryMethod;
}
export declare function validateSelections(selections: readonly OperationSelection[]): string | undefined;
```
