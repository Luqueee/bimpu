import { afterEach, expect, it, vi } from 'vitest';
import { introspectPostgres } from '../../../src/introspectors/postgres';

const state = vi.hoisted(() => ({ connect: vi.fn(), query: vi.fn(), end: vi.fn() }));
vi.mock('pg', () => ({
  Client: class {
    connect = state.connect;
    query = state.query;
    end = state.end;
  },
}));
afterEach(() => vi.resetAllMocks());

it('maps catalog columns and preserves primary key order', async () => {
  state.connect.mockResolvedValue(undefined);
  state.end.mockResolvedValue(undefined);
  state.query
    .mockResolvedValueOnce({
      rows: [
        { table_name: 'items', column_name: 'a', data_type: 'integer', is_nullable: 'NO' },
        { table_name: 'items', column_name: 'b', data_type: 'numeric', is_nullable: 'YES' },
        { table_name: 'items', column_name: 'c', data_type: 'ARRAY', is_nullable: 'YES' },
        { table_name: 'items', column_name: 'd', data_type: 'bytea', is_nullable: 'NO' },
        {
          table_name: 'items',
          column_name: 'e',
          data_type: 'timestamp with time zone',
          is_nullable: 'NO',
        },
        { table_name: 'items', column_name: 'f', data_type: 'boolean', is_nullable: 'NO' },
      ],
    })
    .mockResolvedValueOnce({
      rows: [
        { table_name: 'items', column_name: 'b' },
        { table_name: 'items', column_name: 'a' },
      ],
    });
  expect(
    await introspectPostgres({ url: 'postgres://secret' }, new AbortController().signal, {
      schema: 'shop',
    }),
  ).toEqual({
    items: {
      columns: {
        a: { type: 'number', nullable: false },
        b: { type: 'string', nullable: true },
        c: { type: 'json', nullable: true },
        d: { type: 'bytes', nullable: false },
        e: { type: 'date', nullable: false },
        f: { type: 'boolean', nullable: false },
      },
      primaryKey: ['b', 'a'],
    },
  });
  expect(state.query.mock.calls[0]?.[1]).toEqual(['shop']);
  expect(state.end).toHaveBeenCalledOnce();
});

it('closes on failure without leaking connection details', async () => {
  state.connect.mockRejectedValue(new Error('postgres://secret'));
  state.end.mockResolvedValue(undefined);
  await expect(
    introspectPostgres({ url: 'postgres://secret' }, new AbortController().signal),
  ).rejects.toThrow('Postgres schema introspection failed');
  expect(state.end).toHaveBeenCalledOnce();
});

it('closes on cancellation', async () => {
  state.connect.mockReturnValue(new Promise(() => {}));
  state.end.mockResolvedValue(undefined);
  const controller = new AbortController();
  const result = introspectPostgres({ url: 'postgres://secret' }, controller.signal);
  await vi.waitFor(() => expect(state.connect).toHaveBeenCalledOnce());
  controller.abort();
  await expect(result).rejects.toThrow('aborted');
  expect(state.end).toHaveBeenCalledOnce();
});
