# Public API: @bimpu/discovery

<!-- Changes require maintainer review. -->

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
export type { ContractImporter, ImportDiagnostic, ImportResult } from './importer/index.js';
```
