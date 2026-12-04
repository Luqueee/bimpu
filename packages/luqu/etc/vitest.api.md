# Public API: luqu/vitest

<!-- Changes require maintainer review. -->

## dist/client-manifest/bind.d.ts

```text
export interface ProjectSession {
    readonly project: string;
    readonly manifest: string;
    readonly urls: Readonly<Record<string, string>>;
}
export declare function bindClients(name: string, session: ProjectSession): {
    [k: string]: {
        [k: string]: (input?: {
            readonly path?: unknown;
            readonly query?: unknown;
            readonly body?: unknown;
            readonly headers?: unknown;
        }, signal?: AbortSignal) => Promise<{
            readonly ok: true;
            readonly status: never;
            readonly data: unknown;
        } & {
            readonly response: Response;
            readonly body: string | undefined;
        }>;
    };
};
```

## dist/client-manifest/index.d.ts

```text
export { bindClients } from './bind.js';
export type { ProjectSession } from './bind.js';
```

## dist/vitest/index.d.ts

```text
export { project } from './project.js';
export type { LuquProjects } from './project.js';
```

## dist/vitest/project.d.ts

```text
import { type TestAPI } from 'vitest';
import { type ProjectSession } from '../client-manifest/index.js';
export interface LuquProjects {
}
declare module 'vitest' {
    interface ProvidedContext {
        luquSession?: ProjectSession;
    }
}
/**
 * Select a named project and its typed `clients` fixture.
 * Run the suite with `luqu test`; `luqu generate` prepares editor types without starting services.
 */
export declare function project<Name extends Extract<keyof LuquProjects, string>>(name: Name): {
    readonly test: TestAPI<{
        clients: LuquProjects[Name];
    }>;
};
```
