import { external, ref, service } from '@luqu/runtime';
import { expectTypeOf } from 'vitest';
import { luqu } from '../../src/environment';

const lq = luqu
  .bind('db', external({ url: 'postgres://db' }))
  .bind('api', ({ db }) =>
    service({ command: ['api'], env: { DB: ref(db, 'url') }, ready: { path: '/' } }),
  )
  .bind('length', ({ db }) => db.url.length, { scope: 'test', needs: ['db'] })
  .bind('suiteValue', () => 'shared', { scope: 'suite' });

const env = await lq.start(['api', 'length']);
expectTypeOf(env.api).toEqualTypeOf<Readonly<{ url: string }>>();
expectTypeOf(env.length).toEqualTypeOf<number>();
expectTypeOf(env).not.toHaveProperty('db');

// @ts-expect-error -- not a bound name
void lq.start(['missing']);

luqu.bind('db', external({ url: 'u' })).bind('api', ({ db }) => {
  // @ts-expect-error -- the db resource has no such output
  void ref(db, 'urll');
  return service({ command: ['x'], ready: { path: '/' } });
});

luqu.bind('db', external({ url: 'u' })).bind(
  'x',
  (given) => {
    expectTypeOf(given).not.toHaveProperty('db');
    return 1;
  },
  { scope: 'test', needs: [] },
);

luqu
  .bind('perTest', () => 1, { scope: 'test' })
  // @ts-expect-error -- a suite value cannot need a test value: it lives longer
  .bind('perSuite', () => 2, { scope: 'suite', needs: ['perTest'] });

const session = await lq.scope('session', ['api']);
const test = await session.scope('test', ['api']);
expectTypeOf(test.values.api).toEqualTypeOf<Readonly<{ url: string }>>();

// @ts-expect-error -- 'session' is the only scope a project opens directly
void lq.scope('test', ['api']);
