# Public API: @bimpu/runtime

<!-- Changes require maintainer review. -->

## dist/index.d.ts

```text
export { withEnvironment } from './processes/index.js';
export type { ServiceProcess } from './processes/index.js';
```

## dist/processes/environment.d.ts

```text
import type { ServiceProcess } from './model.js';
/** Run work once all owned services are ready, then release them in reverse startup order. */
export declare function withEnvironment<TResult>(services: Readonly<Record<string, ServiceProcess>>, use: (urls: Readonly<Record<string, string>>) => Promise<TResult>, signal?: AbortSignal): Promise<TResult>;
```

## dist/processes/index.d.ts

```text
export { withEnvironment } from './environment.js';
export type { ServiceProcess } from './model.js';
```

## dist/processes/model.d.ts

```text
export interface ServiceProcess {
    readonly cwd: string;
    readonly command: readonly string[];
    readonly env?: Readonly<Record<string, string | {
        readonly service: string;
    }>>;
    readonly ready: {
        readonly path: string;
        readonly timeoutMs: number;
    };
}
```
