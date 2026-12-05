import { external } from '@luqu/runtime';
import { expect, it } from 'vitest';
import { luqu } from '../../src/environment';
import type { Runner } from '../../src/environment';

const lq = luqu.bind('db', external({ url: 'postgres://db' }));

/** A runner that records its calls and runs the file by hand, like a real one does. */
function fake(outputs: ReturnType<Runner['outputs']>) {
  const tests: { name: string; options: object; fn: () => unknown; kind: string }[] = [];
  const hooks: { before?: () => unknown; after?: () => unknown } = {};
  const declare = (kind: string) => (name: string, options: object, fn: () => unknown) => {
    tests.push({ name, options, fn, kind });
  };
  const runner: Runner<{ timeout?: number }> = {
    test: Object.assign(declare('test'), { skip: declare('skip'), only: declare('only') }),
    beforeAll: (fn) => (hooks.before = fn),
    afterAll: (fn) => (hooks.after = fn),
    outputs: () => outputs,
  };
  return { runner, tests, hooks };
}

it('opens only what the declared tests need, once per file, and hands each test its values', async () => {
  const { runner, tests, hooks } = fake({ db: { url: 'postgres://shared' } });
  const test = lq.test(runner);
  const seen: unknown[] = [];
  test('a', { needs: ['db'], timeout: 5 }, (values) => seen.push(values.db.url));
  test.skip('b', { needs: ['db'] }, () => {});
  expect(tests.map((t) => [t.name, t.kind])).toEqual([
    ['a', 'test'],
    ['b', 'skip'],
  ]);
  expect(tests[0]?.options).toMatchObject({ timeout: 5 });
  await hooks.before?.();
  await tests[0]?.fn();
  await hooks.after?.();
  expect(seen).toEqual(['postgres://shared']);
});

it('fails with a clear message outside luqu test', async () => {
  const { runner, tests, hooks } = fake(undefined);
  lq.test(runner)('a', { needs: ['db'] }, () => {});
  await expect(async () => hooks.before?.()).rejects.toThrow('luqu test');
  await expect(async () => tests[0]?.fn()).rejects.toThrow('luqu test');
});

it('releases the test scope when the body fails', async () => {
  const closed: string[] = [];
  const { runner, tests, hooks } = fake({ db: { url: 'x' } });
  const withValue = lq.value(
    'conn',
    () => ({ [Symbol.asyncDispose]: async () => void closed.push('conn') }),
    { scope: 'test', needs: ['db'] },
  );
  withValue.test(runner)('a', { needs: ['conn'] }, () => {
    throw new Error('boom');
  });
  await hooks.before?.();
  await expect(async () => tests[0]?.fn()).rejects.toThrow('boom');
  expect(closed).toEqual(['conn']);
});
