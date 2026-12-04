# Public API: @luqu/codegen

<!-- Changes require maintainer review. -->

## dist/generation/http/artifacts.d.ts

```text
import type { PortableHttpContract } from '@luqu/contracts';
export declare function checkGenerated(contract: PortableHttpContract, directory: string): Promise<readonly string[]>;
export declare function writeGenerated(contract: PortableHttpContract, directory: string): Promise<void>;
```

## dist/generation/http/generate.d.ts

```text
import type { PortableHttpContract } from '@luqu/contracts';
export interface GeneratedArtifacts {
    readonly files: Readonly<Record<string, string>>;
}
export declare function generateClient(input: PortableHttpContract): Promise<GeneratedArtifacts>;
```

## dist/generation/http/index.d.ts

```text
export { generateClient } from './generate.js';
export type { GeneratedArtifacts } from './generate.js';
export { checkGenerated, writeGenerated } from './artifacts.js';
export { generateProjectClients } from './project-clients.js';
export type { GeneratedProjectClients } from './project-clients.js';
export { generateOpenApi } from './openapi.js';
```

## dist/generation/http/openapi.d.ts

```text
import type { PortableHttpContract } from '@luqu/contracts';
export declare function generateOpenApi(contract: PortableHttpContract, title: string): {
    readonly files: Readonly<Record<string, string>>;
};
```

## dist/generation/http/project-clients.d.ts

```text
import type { PortableHttpContract } from '@luqu/contracts';
export interface GeneratedProjectClients {
    readonly manifest: string;
    readonly declarations: string;
}
/** Generate a project manifest and Vitest declaration from the same confirmed HTTP contracts. */
export declare function generateProjectClients(project: string, contracts: Readonly<Record<string, PortableHttpContract>>): Promise<GeneratedProjectClients>;
```

## dist/generation/index.d.ts

```text
export { checkGenerated, generateClient, generateOpenApi, generateProjectClients, writeGenerated, } from './http/index.js';
export type { GeneratedArtifacts, GeneratedProjectClients } from './http/index.js';
```

## dist/index.d.ts

```text
export { checkGenerated, generateClient, generateOpenApi, generateProjectClients, writeGenerated, } from './generation/index.js';
export type { GeneratedArtifacts, GeneratedProjectClients } from './generation/index.js';
export { bundleSchemas, listKeys, mapKeys, scalarKeys, schemaKeys } from './schemas/index.js';
```

## dist/schemas/index.d.ts

```text
export { bundleSchemas, listKeys, mapKeys, scalarKeys, schemaKeys } from './json-schema/index.js';
```

## dist/schemas/json-schema/bundle.d.ts

```text
import type { JsonValue, PortableSchema } from '@luqu/contracts';
export interface SchemaBundle {
    readonly schema: {
        readonly $defs: Readonly<Record<string, JsonValue>>;
    };
    readonly names: ReadonlyMap<string, string>;
}
export declare function bundleSchemas(schemas: readonly PortableSchema[]): SchemaBundle;
```

## dist/schemas/json-schema/index.d.ts

```text
export { bundleSchemas } from './bundle.js';
export { listKeys, mapKeys, scalarKeys, schemaKeys } from './keywords.js';
```

## dist/schemas/json-schema/keywords.d.ts

```text
export declare const scalarKeys: Readonly<Record<string, true>>;
export declare const schemaKeys: Readonly<Record<string, true>>;
export declare const listKeys: Readonly<Record<string, true>>;
export declare const mapKeys: Readonly<Record<string, true>>;
export declare function supportedKeyword(key: string): boolean;
```
