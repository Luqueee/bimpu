import type { Bindings, Names, Scope, Selected, SessionOutputs } from './bindings';

/** Declares one test in a runner: its name, the runner's own options and its body. */
export type RunnerTest<O extends object> = (name: string, options: O, fn: () => unknown) => unknown;

/**
 * What Luqu needs from a test runner. Vitest, `node:test` and others implement it with a few lines;
 * Luqu never imports any of them.
 *
 * @typeParam O - The runner's own per-test options (timeouts, retries...), passed through untouched.
 * @remarks `beforeAll` and `afterAll` must be per test file and run after the file has declared its
 * tests, which is what every runner does. `outputs` returns what `luqu test` handed to this worker.
 */
export interface Runner<O extends object = object> {
  /** Declares a test; `skip` and `only` declare a skipped or focused one. */
  readonly test: RunnerTest<O> & { readonly skip: RunnerTest<O>; readonly only: RunnerTest<O> };
  /** Runs `fn` once before the first test of the file. */
  beforeAll(fn: () => unknown): unknown;
  /** Runs `fn` once after the last test of the file. */
  afterAll(fn: () => unknown): unknown;
  /** The outputs of the resources `luqu test` acquired; `undefined` outside `luqu test`. */
  outputs(): SessionOutputs | undefined;
}

/** Options of a test declared through {@link LuquTest}: the runner's own, plus the bindings it uses. */
export type LuquTestOptions<N extends readonly string[], O extends object> = O & {
  /** The bindings the test receives, and what they need. Only these are opened. */
  readonly needs: N;
};

/** Declares one test; the callback receives the bindings listed in `needs`, typed. */
export interface LuquRegister<B extends Bindings, O extends object> {
  <const N extends readonly Names<B>[]>(
    name: string,
    options: LuquTestOptions<N, O>,
    fn: (values: Selected<B, N[number]>) => unknown,
  ): void;
}

/** `test` of a project: declare tests that use its bindings. `skip` and `only` work as in the runner. */
export interface LuquTest<B extends Bindings, O extends object> extends LuquRegister<B, O> {
  readonly skip: LuquRegister<B, O>;
  readonly only: LuquRegister<B, O>;
}

/** The part of a `Luqu` that connects it to a runner: opening the session scope. */
interface Attachable<B extends Bindings> {
  scope(
    kind: 'session',
    names: readonly Names<B>[],
    options: { readonly outputs: SessionOutputs },
  ): Promise<Scope<B, Names<B>>>;
}

function missing(): never {
  throw new Error('Run these tests with `luqu test`: it acquires the project resources');
}

/** Connects a project to a runner; see `Luqu.test`. */
export function createTest<B extends Bindings, O extends object>(
  lq: Attachable<B>,
  runner: Runner<O>,
): LuquTest<B, O> {
  const wanted = new Set<Names<B>>();
  let session: Scope<B, Names<B>> | undefined;
  let suite: Scope<B, Names<B>> | undefined;
  runner.beforeAll(async () => {
    const outputs = runner.outputs() ?? missing();
    const names = [...wanted];
    session = await lq.scope('session', names, { outputs });
    suite = await session.scope('suite', names);
  });
  runner.afterAll(async () => {
    await session?.close();
  });
  const register =
    (run: RunnerTest<O>): LuquRegister<B, O> =>
    (name, options, fn) => {
      for (const binding of options.needs) wanted.add(binding);
      run(name, options, async () => {
        const scope = await (suite ?? missing()).scope('test', options.needs);
        try {
          await fn(scope.values);
        } finally {
          await scope.close();
        }
      });
    };
  return Object.assign(register(runner.test), {
    skip: register(runner.test.skip),
    only: register(runner.test.only),
  });
}
