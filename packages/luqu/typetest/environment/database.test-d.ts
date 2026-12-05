import { external } from '@luqu/runtime';
import type { DatabaseSchema } from '@luqu/runtime';
import { expectTypeOf } from 'vitest';
import { luqu } from '../../src/environment';

const schema = {
  users: {
    columns: {
      id: { type: 'number', nullable: false },
      bio: { type: 'string', nullable: true },
      data: { type: 'json', nullable: false },
    },
    primaryKey: ['id'],
  },
  memberships: {
    columns: {
      user_id: { type: 'number', nullable: false },
      team: { type: 'string', nullable: false },
    },
    primaryKey: ['user_id', 'team'],
  },
} as const satisfies DatabaseSchema;

const lq = luqu.bind('db', external({ url: 'postgres://db' }), { schema });

async function checks() {
  await using env = await lq.start(['db']);
  const { client } = env.db;
  expectTypeOf(env.db.url).toEqualTypeOf<string>();
  const user = await client.get('users', 1);
  expectTypeOf(user).toEqualTypeOf<
    { readonly id: number; readonly bio: string | null; readonly data: unknown } | undefined
  >();
  await client.get('memberships', { user_id: 1, team: 'a' });
  // @ts-expect-error -- a composite key is an object of its columns
  await client.get('memberships', 1);
  // @ts-expect-error -- not a table
  await client.find('missing');
  await client.find('users', { bio: null });
  // @ts-expect-error -- json columns cannot be compared
  await client.find('users', { data: {} });
  // @ts-expect-error -- wrong value type
  await client.count('users', { id: 'a' });
  expectTypeOf(await client.count('users')).toEqualTypeOf<number>();
}
export type Checks = typeof checks;
