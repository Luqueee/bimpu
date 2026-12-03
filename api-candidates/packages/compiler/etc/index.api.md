# Public API: @bimpu/compiler

<!-- Changes require maintainer review. -->

## dist/generation/artifacts.d.ts

```text
import type { PortableHttpContract } from '@bimpu/contracts';
export declare function checkGenerated(contract: PortableHttpContract, directory: string): Promise<readonly string[]>;
export declare function writeGenerated(contract: PortableHttpContract, directory: string): Promise<void>;
```

## dist/generation/generate.d.ts

```text
import type { PortableHttpContract } from '@bimpu/contracts';
export interface GeneratedArtifacts {
    readonly files: Readonly<Record<string, string>>;
}
export declare function generateClient(input: PortableHttpContract): Promise<GeneratedArtifacts>;
```

## dist/generation/index.d.ts

```text
export { checkGenerated, writeGenerated } from './artifacts.js';
export { generateClient } from './generate.js';
export type { GeneratedArtifacts } from './generate.js';
```

## dist/index.d.ts

```text
export { importOpenApi } from './openapi/index.js';
export type { OpenApiImportOptions } from './openapi/index.js';
export { checkGenerated, generateClient, writeGenerated } from './generation/index.js';
export type { GeneratedArtifacts } from './generation/index.js';
```

## dist/openapi/import.d.ts

```text
import type { PortableHttpContract } from '@bimpu/contracts';
export interface OpenApiImportOptions {
    readonly roots: readonly string[];
}
export declare function importOpenApi(path: string, options: OpenApiImportOptions): Promise<PortableHttpContract>;
```

## dist/openapi/index.d.ts

```text
export { importOpenApi } from './import.js';
export type { OpenApiImportOptions } from './import.js';
```
