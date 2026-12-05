import { external } from '@luqu/runtime';
import { describe, expect, it } from 'vitest';
import { luqu } from '../../src/environment';
import type { Bindings, Luqu, ScopeKind, ValueOptions } from '../../src/environment';

function untyped(lq: Luqu<Bindings>): {
  value(
    name: string,
    factory: () => unknown,
    options: ValueOptions<ScopeKind, readonly string[]>,
  ): unknown;
} {
  return lq;
}

function counted(log: string[]) {
  let next = 0;
  const handle = (label: string, id: number): AsyncDisposable => ({
    async [Symbol.asyncDispose]() {
      log.push(`dispose ${label}${id}`);
    },
  });
  return luqu
    .bind('db', external({ url: 'postgres://db' }))
    .value('client', ({ db }) => ({ url: db.url, ...handle('client', ++next) }), {
      scope: 'suite',
      needs: ['db'],
    })
    .value('user', ({ client }) => ({ via: client.url, ...handle('user', ++next) }), {
      scope: 'test',
      needs: ['client'],
    });
}

describe('scopes', () => {
  it('builds each value in its own scope and disposes it there, innermost first', async () => {
    const log: string[] = [];
    const lq = counted(log);
    const session = await lq.scope('session', ['db', 'client', 'user']);
    const suite = await session.scope('suite', ['db', 'client', 'user']);
    const first = await suite.scope('test', ['user']);
    const second = await suite.scope('test', ['user']);
    expect(first.values.user.via).toBe('postgres://db');
    expect(first.values.user).not.toBe(second.values.user);
    await first.close();
    expect(log).toEqual(['dispose user2']);
    await session.close();
    expect(log).toEqual(['dispose user2', 'dispose user3', 'dispose client1']);
  });

  it('does not rebuild a suite value for each test', async () => {
    const log: string[] = [];
    const lq = counted(log);
    const session = await lq.scope('session', ['user']);
    const suite = await session.scope('suite', ['user']);
    const a = await suite.scope('test', ['user']);
    const b = await suite.scope('test', ['user']);
    expect(a.values.user.via).toBe(b.values.user.via);
    expect(log).toEqual([]);
    await session.close();
    expect(log.filter((line) => line.startsWith('dispose client'))).toEqual(['dispose client1']);
  });

  it('start gives a fresh test value every time', async () => {
    const lq = counted([]);
    await using one = await lq.start(['user']);
    await using two = await lq.start(['user']);
    expect(one.user).not.toBe(two.user);
  });

  it('only gives a factory the bindings it declared', async () => {
    const lq = luqu
      .bind('db', external({ url: 'u' }))
      .value('probe', (seen) => Object.keys(seen), { scope: 'test', needs: ['db'] })
      .value('blind', (seen) => Object.keys(seen), { scope: 'test' });
    await using env = await lq.start(['probe', 'blind']);
    expect(env.probe).toEqual(['db']);
    expect(env.blind).toEqual([]);
  });

  it('refuses a value that needs something shorter-lived, and unopened bindings', async () => {
    const lq = luqu.value('t', () => 1, { scope: 'test' });
    expect(() => untyped(lq).value('s', () => 2, { scope: 'suite', needs: ['t'] })).toThrow(
      'it lives shorter',
    );
    const withDb = luqu.bind('db', external({ url: 'u' })).value('c', () => 1, {
      scope: 'suite',
    });
    const session = await withDb.scope('session', ['db']);
    await expect(session.scope('suite', ['c'])).resolves.toBeDefined();
    const narrow = await luqu
      .bind('db', external({ url: 'u' }))
      .value('x', ({ db }) => db.url, { scope: 'test', needs: ['db'] })
      .scope('session', []);
    await expect(narrow.scope('test', ['x'])).rejects.toThrow('was not acquired by the session');
  });

  it('keeps a failed factory from leaking what was already built', async () => {
    const log: string[] = [];
    const lq = counted(log).value(
      'boom',
      () => {
        throw new Error('boom');
      },
      { scope: 'suite', needs: ['client'] },
    );
    await expect(lq.start(['boom'])).rejects.toThrow('boom');
    expect(log).toEqual(['dispose client1']);
  });
});
