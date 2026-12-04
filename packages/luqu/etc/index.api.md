# Public API: luqu

<!-- Changes require maintainer review. -->

## dist/config/define.d.ts

```text
import type { LuquConfig } from './model.js';
/** Define the source, process and test files for each named Luqu project. */
export declare function defineTestConfig(config: LuquConfig): LuquConfig;
```

## dist/config/index.d.ts

```text
export { defineTestConfig } from './define.js';
export type { LuquConfig, LuquSources, ConfiguredProject, ServiceSource } from './model.js';
```

## dist/config/model.d.ts

```text
import type { PortableHttpContract } from '@luqu/contracts';
import type { SourceAdapter } from '@luqu/discovery';
import type { FiberSourceConfig, GinSourceConfig } from '@luqu/discovery-go';
import type { ExpressSourceConfig, FastifySourceConfig } from '@luqu/discovery-ts';
import type { ServiceProcess } from '@luqu/runtime';
export interface LuquSources {
    readonly express: ExpressSourceConfig;
    readonly fastify: FastifySourceConfig;
    readonly fiber: FiberSourceConfig;
    readonly gin: GinSourceConfig;
}
export type ServiceSource = {
    readonly [K in keyof LuquSources]: {
        readonly kind: K;
    } & LuquSources[K];
}[keyof LuquSources];
export interface ConfiguredProject {
    readonly include: readonly string[];
    readonly services: Readonly<Record<string, {
        readonly source: ServiceSource;
        readonly process: ServiceProcess;
        readonly openapi?: string;
    }>>;
}
export interface LuquConfig {
    readonly adapters?: readonly SourceAdapter<PortableHttpContract>[];
    readonly projects: Readonly<Record<string, ConfiguredProject>>;
}
```

## dist/index.d.ts

```text
export { defineProject } from '@luqu/core';
export type { ProjectDefinition } from '@luqu/core';
export { defineHttpContract } from '@luqu/contracts';
export type { GetOperation, HttpContract } from '@luqu/contracts';
export { defineTestConfig } from './config/index.js';
export type { LuquConfig, LuquSources } from './config/index.js';
```
