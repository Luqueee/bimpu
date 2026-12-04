# Public API: luq

<!-- Changes require maintainer review. -->

## dist/config/define.d.ts

```text
import type { LuqConfig } from './model.js';
/** Define the source, process and test files for each named Luq project. */
export declare function defineTestConfig(config: LuqConfig): LuqConfig;
```

## dist/config/index.d.ts

```text
export { defineTestConfig } from './define.js';
export type { LuqConfig, ConfiguredProject, ServiceSource } from './model.js';
```

## dist/config/model.d.ts

```text
import type { ServiceProcess } from '@luq/runtime';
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
    }>>;
}
export interface LuqConfig {
    readonly projects: Readonly<Record<string, ConfiguredProject>>;
}
export {};
```

## dist/index.d.ts

```text
export { defineProject } from '@luq/core';
export type { ProjectDefinition } from '@luq/core';
export { defineHttpContract } from '@luq/contracts';
export type { GetOperation, HttpContract } from '@luq/contracts';
export { defineTestConfig } from './config/index.js';
export type { LuqConfig } from './config/index.js';
```
