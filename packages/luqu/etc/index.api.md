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
export type { LuquConfig, ConfiguredProject, ServiceSource } from './model.js';
```

## dist/config/model.d.ts

```text
import type { ServiceProcess } from '@luqu/runtime';
interface OperationSelection {
    readonly id: string;
    readonly path: string;
}
export type ServiceSource = {
    readonly kind: 'express';
    readonly root: string;
    readonly entry: string;
    readonly operation: OperationSelection;
} | {
    readonly kind: 'fiber';
    readonly root: string;
    readonly analyzer?: string;
    readonly operations: readonly OperationSelection[];
};
export interface ConfiguredProject {
    readonly include: readonly string[];
    readonly services: Readonly<Record<string, {
        readonly source: ServiceSource;
        readonly process: ServiceProcess;
        readonly openapi?: string;
    }>>;
}
export interface LuquConfig {
    readonly projects: Readonly<Record<string, ConfiguredProject>>;
}
export {};
```

## dist/index.d.ts

```text
export { defineProject } from '@luqu/core';
export type { ProjectDefinition } from '@luqu/core';
export { defineHttpContract } from '@luqu/contracts';
export type { GetOperation, HttpContract } from '@luqu/contracts';
export { defineTestConfig } from './config/index.js';
export type { LuquConfig } from './config/index.js';
```
