import { external } from '@luqu/runtime';
import { expectTypeOf } from 'vitest';
import { luqu } from '../../src/environment';
import { testFor } from '../../src/vitest';

const lq = luqu
  .bind('db', external({ url: 'postgres://db' }))
  .value('length', ({ db }) => db.url.length, { scope: 'test', needs: ['db'] });
const test = testFor(lq);

test('gets what it uses, typed', { needs: ['db', 'length'] }, (values) => {
  expectTypeOf(values.db).toEqualTypeOf<Readonly<{ url: string }>>();
  expectTypeOf(values.length).toEqualTypeOf<number>();
});

test('does not get what it did not ask for', { needs: ['db'] }, (values) => {
  expectTypeOf(values).not.toHaveProperty('length');
});

// @ts-expect-error -- not a bound name
test('unknown', { needs: ['missing'] }, () => {});

// @ts-expect-error -- `use` is required: it decides what the test opens
test('no use', {}, () => {});

test.skip('can be skipped', { needs: ['db'] }, () => {});
test.only('can be focused', { needs: ['db'], timeout: 1000 }, () => {});
