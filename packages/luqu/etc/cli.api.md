# Public API: luqu/cli

<!-- Changes require maintainer review. -->

## dist/cli/commands.d.ts

```text
/** Options shared by every command: the same defaults as running `luqu` in a shell. */
export interface CommandOptions {
    /** Project directory holding `luqu.config.ts`; defaults to the working directory. */
    readonly cwd?: string;
    /** Process only this configured project; defaults to all of them in config order. */
    readonly project?: string;
    /** Test runner for a `luqu` project (`luqu test`): `vitest` (default) or `node:test`. */
    readonly runner?: 'vitest' | 'node:test';
    readonly signal?: AbortSignal;
}
export interface GeneratedProject {
    readonly project: string;
    /** Project-relative paths written or confirmed up to date. */
    readonly files: readonly string[];
}
export interface CheckedProject {
    readonly project: string;
    /** Project-relative paths that are missing or differ from a fresh generation. */
    readonly stale: readonly string[];
}
/** Discovers the services of each project and writes its generated clients (`luqu generate`). */
export declare function generateProjects(options?: CommandOptions): Promise<readonly GeneratedProject[]>;
/** Compares generated files with a fresh generation without writing anything (`luqu generate --check`). */
export declare function checkProjects(options?: CommandOptions): Promise<readonly CheckedProject[]>;
/**
 * Generates and runs the tests (`luqu test`). A config that exports a `luqu` project acquires its
 * resources and runs every test file; a project config starts its services and runs its includes.
 */
export declare function testProjects(options?: CommandOptions): Promise<void>;
/**
 * Reads the schema of a database binding of a `luqu` project and writes `.luqu/<name>/schema.ts`
 * (`luqu introspect <name>`); with `check` it only compares.
 */
export declare function introspectProject(options: CommandOptions & {
    readonly name: string;
    readonly check: boolean;
}): Promise<void>;
```

## dist/cli/index.d.ts

```text
export { checkProjects, generateProjects, testProjects } from './commands.js';
export type { CheckedProject, CommandOptions, GeneratedProject } from './commands.js';
```
