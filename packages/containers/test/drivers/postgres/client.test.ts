import { afterEach, expect, it, vi } from 'vitest';
import type { DatabaseSchema } from '@luqu/runtime';
import { postgresClient } from '../../../src/drivers/postgres';

const state = vi.hoisted(() => ({ connect: vi.fn(), query: vi.fn(), end: vi.fn() }));
vi.mock('pg', () => ({
  Client: class {
    connect = state.connect;
    query = state.query;
    end = state.end;
  },
}));
afterEach(() => vi.resetAllMocks());

const schema = {
  'a"b': {
    columns: {
      id: { type: 'number', nullable: false },
      'x"y': { type: 'string', nullable: true },
      data: { type: 'json', nullable: false },
    },
    primaryKey: ['id'],
  },
  pairs: {
    columns: { a: { type: 'number', nullable: false }, b: { type: 'string', nullable: false } },
    primaryKey: ['a', 'b'],
  },
  unkeyed: { columns: { id: { type: 'number', nullable: false } }, primaryKey: [] },
} as const satisfies DatabaseSchema;

it('quotes identifiers, parameterizes values, filters null and orders rows', async () => {
  const client = await postgresClient({ url: 'postgres://secret' }, schema);
  state.query.mockResolvedValueOnce({ rows: [{ id: 1, 'x"y': null, data: {} }] });
  expect(await client.get('a"b', 1)).toEqual({ id: 1, 'x"y': null, data: {} });
  expect(state.query).toHaveBeenLastCalledWith('SELECT * FROM "a""b" WHERE "id" = $1 LIMIT 1', [1]);
  state.query.mockResolvedValueOnce({ rows: [] });
  expect(await client.find('a"b', { 'x"y': null, id: 2 })).toEqual([]);
  expect(state.query).toHaveBeenLastCalledWith(
    'SELECT * FROM "a""b" WHERE "x""y" IS NULL AND "id" = $1 ORDER BY "id"',
    [2],
  );
  state.query.mockResolvedValueOnce({ rows: [{ count: 3 }] });
  expect(await client.count('a"b', { id: 2 })).toBe(3);
  expect(state.query).toHaveBeenLastCalledWith(
    'SELECT count(*)::int AS count FROM "a""b" WHERE "id" = $1',
    [2],
  );
  await client[Symbol.asyncDispose]();
  await client[Symbol.asyncDispose]();
  expect(state.end).toHaveBeenCalledOnce();
});

it('handles composite keys and rejects invalid requests', async () => {
  const client = await postgresClient({}, schema);
  state.query.mockResolvedValue({ rows: [] });
  expect(await client.get('pairs', { a: 1, b: 'x' })).toBeUndefined();
  expect(state.query).toHaveBeenLastCalledWith(
    'SELECT * FROM "pairs" WHERE "a" = $1 AND "b" = $2 LIMIT 1',
    [1, 'x'],
  );
  await expect(client.get('unkeyed', {})).rejects.toThrow('unkeyed');
  const broad: DatabaseSchema = schema;
  const unsafe = await postgresClient({}, broad);
  await expect(unsafe.get('pairs', { a: 1 })).rejects.toThrow('Missing primary key column b');
  await expect(unsafe.find('missing')).rejects.toThrow('Unknown table: missing');
  await expect(unsafe.find('a"b', { data: {} })).rejects.toThrow('Invalid filter column');
  await client[Symbol.asyncDispose]();
  await unsafe[Symbol.asyncDispose]();
});

it('reports stale schemas and connection failures without leaking values', async () => {
  const client = await postgresClient({}, schema);
  state.query.mockResolvedValue({ rows: [{ id: 'secret', 'x"y': null, data: {} }] });
  await expect(client.find('a"b')).rejects.toThrow(
    'generated schema is probably stale; run luqu introspect',
  );
  await expect(client.find('a"b')).rejects.not.toThrow('secret');
  await client[Symbol.asyncDispose]();
  state.end.mockResolvedValue(undefined);
  state.connect.mockRejectedValue(new Error('postgres://secret'));
  await expect(postgresClient({ url: 'postgres://secret' }, schema)).rejects.toThrow(
    'Postgres client connection failed',
  );
});
