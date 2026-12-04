# Public API: bimpu

<!-- Changes require maintainer review. -->

## dist/config/define.d.ts

```text
import type { BimpuConfig } from './model.js';
/** Define the source, process and test files for each named Bimpu project. */
export declare function defineTestConfig(config: BimpuConfig): BimpuConfig;
```

## dist/config/index.d.ts

```text
export { defineTestConfig } from './define.js';
export type { BimpuConfig, ConfiguredProject, ServiceSource } from './model.js';
```

## dist/config/model.d.ts

```text
import type { ServiceProcess } from '@bimpu/runtime';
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
export interface BimpuConfig {
    readonly projects: Readonly<Record<string, ConfiguredProject>>;
}
export {};
```

## dist/index.d.ts

```text
export { defineProject } from '@bimpu/core';
export type { ProjectDefinition } from '@bimpu/core';
export { defineHttpContract } from '@bimpu/contracts';
export type { GetOperation, HttpContract } from '@bimpu/contracts';
export { defineTestConfig } from './config/index.js';
export type { BimpuConfig } from './config/index.js';
```
