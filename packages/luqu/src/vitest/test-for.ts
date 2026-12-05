import { inject, test } from 'vitest';
import type { TestOptions } from 'vitest';
import type { Bindings, Luqu, Names, Scope, Selected, SessionOutputs } from '../environment';

declare module 'vitest' {
  interface ProvidedContext {
    /** Outputs of the resources that `luqu test` acquired; present only when run by `luqu test`. */
    luquOutputs?: SessionOutputs;
  }
}

/** Options of a test declared with {@link testFor}: Vitest's own, plus the bindings it uses. */
export interface LuquTestOptions<N extends readonly string[]> extends TestOptions {
  /** The bindings the test receives in its context, and what they need. Only these are opened. */
  readonly use: N;
}

/** Declares one test; the callback receives the bindings listed in `use`, typed. */
export interface LuquRegister<B extends Bindings> {
  <const N extends readonly Names<B>[]>(
    name: string,
    options: LuquTestOptions<N>,
    fn: (values: Selected<B, N[number]>) => unknown,
  ): void;
}

/** `test` of a project: declare tests that use its bindings. `skip` and `only` work as in Vitest. */
export interface LuquTest<B extends Bindings> extends LuquRegister<B> {
  readonly skip: LuquRegister<B>;
  readonly only: LuquRegister<B>;
}

type Runner<B extends Bindings> = (
  name: string,
  options: TestOptions,
  fn: (context: { luquSuite: Scope<B, Names<B>> }) => unknown,
) => unknown;

/**
 * Connects a Luqu project to Vitest.
 *
 * `luqu test` acquires the project's resources once, in its main process, and hands their outputs
 * to the workers. In each test file the worker attaches to them and opens a `suite` scope; every
 * test then gets its own `test` scope, closed (values disposed in reverse order) when it ends.
 * `session` values are rebuilt in each worker, never sent from the main process.
 *
 * @typeParam B - The bindings of the project, which type what `use` offers.
 * @param lq - The project, usually the default export of `luqu.config.ts`.
 * @returns A `test` function. Export it from a shared module and import it in your tests.
 * @throws When a test runs outside `luqu test`: the resources would not exist.
 * @remarks The callback receives the bindings, not Vitest's context: import `expect` and
 * `onTestFinished` from `vitest`. Concurrent tests are not offered.
 * @example
 * ```ts
 * // test.ts
 * import { testFor } from 'luqu/vitest';
 * import lq from './luqu.config';
 * export const test = testFor(lq);
 *
 * // users.test.ts
 * import { test } from './test';
 * import { expect } from 'vitest';
 * test('creates a user', { use: ['api', 'db'] }, async ({ api, db }) => {
 *   const response = await fetch(`${api.url}/users`, { method: 'POST' });
 *   expect(response.status).toBe(201);
 * });
 * ```
 */
export function testFor<B extends Bindings>(lq: Luqu<B>): LuquTest<B> {
  const wanted = new Set<Names<B>>();
  const base = test
    .extend('luquOutputs', { scope: 'worker' }, () => {
      const outputs = inject('luquOutputs');
      if (!outputs)
        throw new Error('Run these tests with `luqu test`: it acquires the project resources');
      return outputs;
    })
    .extend('luquSuite', { scope: 'file' }, async ({ luquOutputs }, { onCleanup }) => {
      const names = [...wanted];
      const session = await lq.scope('session', names, { outputs: luquOutputs });
      onCleanup(() => session.close());
      return session.scope('suite', names);
    });
  const register =
    (run: Runner<B>): LuquRegister<B> =>
    (name, { use, ...options }, fn) => {
      for (const binding of use) wanted.add(binding);
      // Vitest reads this parameter to learn which fixtures to build, so it must be destructured.
      run(name, options, async ({ luquSuite }) => {
        const scope = await luquSuite.scope('test', use);
        try {
          await fn(scope.values);
        } finally {
          await scope.close();
        }
      });
    };
  return Object.assign(register(base), {
    skip: register(base.skip),
    only: register(base.only),
  });
}
