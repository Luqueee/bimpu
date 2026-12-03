import { describe, expect, it, vi } from 'vitest';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import {
  http,
  HttpResponseParseError,
  type HttpStatusError,
  type HttpValidationError,
} from '@bimpu/http';

const stringSchema: StandardSchemaV1<unknown, string> = {
  '~standard': {
    version: 1,
    vendor: 'bimpu-test',
    validate(value) {
      return typeof value === 'string' ? { value } : { issues: [{ message: 'Expected a string' }] };
    },
  },
};

interface User {
  readonly id: string;
  readonly name: string;
}

const userSchema: StandardSchemaV1<unknown, User> = {
  '~standard': {
    version: 1,
    vendor: 'bimpu-test',
    validate(value) {
      if (typeof value !== 'object' || value === null)
        return { issues: [{ message: 'Expected an object' }] };
      return 'id' in value &&
        typeof value.id === 'string' &&
        'name' in value &&
        typeof value.name === 'string'
        ? { value: { id: value.id, name: value.name } }
        : { issues: [{ message: 'Expected user fields' }] };
    },
  },
};

const paramsSchema: StandardSchemaV1<{ readonly id: string }, { readonly id: string }> = {
  '~standard': {
    version: 1,
    vendor: 'bimpu-test',
    validate(value) {
      if (
        typeof value === 'object' &&
        value !== null &&
        'id' in value &&
        typeof value.id === 'string' &&
        value.id.length > 0
      ) {
        return { value: { id: value.id } };
      }
      return { issues: [{ message: 'Expected a non-empty id' }] };
    },
  },
};

const contract = http.define({
  getUser: { method: 'GET', path: '/users/:id', params: paramsSchema, response: userSchema },
  health: { method: 'GET', path: '/health', response: stringSchema },
});

describe('HTTP client', () => {
  it('encodes path parameters and rejects invalid values before transport', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({ id: 'u1', name: 'Ada' }),
    );
    const client = http.client({ baseUrl: 'http://example.test/api/', contract, fetch });
    const user = await client.call('getUser', { id: 'u/1' });
    expect(user).toEqual({ id: 'u1', name: 'Ada' });
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0]?.[0]).toEqual(new URL('http://example.test/api/users/u%2F1'));
    await expect(client.call('getUser', { id: '' })).rejects.toMatchObject({
      name: 'HttpValidationError',
      phase: 'request',
    });
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('validates successful response bodies and identifies their validation phase', async () => {
    const client = http.client({
      baseUrl: 'http://example.test',
      contract,
      fetch: async () => Response.json({ id: 1, name: 'Ada' }),
    });

    await expect(client.call('getUser', { id: 'u1' })).rejects.toMatchObject({
      name: 'HttpValidationError',
      phase: 'response',
    } satisfies Partial<HttpValidationError>);
  });

  it('retains invalid JSON bodies for parse-error inspection', async () => {
    const client = http.client({
      baseUrl: 'http://example.test',
      contract,
      fetch: async () => new Response('not json'),
    });

    try {
      await client.call('getUser', { id: 'u1' });
      throw new Error('Expected invalid JSON to fail');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpResponseParseError);
      if (!(error instanceof HttpResponseParseError)) throw error;
      expect(await error.response.text()).toBe('not json');
    }
  });

  it('preserves non-success responses for explicit negative-path inspection', async () => {
    const response = new Response('not found', {
      status: 404,
      headers: { 'x-request-id': 'req-7' },
    });
    const client = http.client({
      baseUrl: 'http://example.test',
      contract,
      fetch: async () => response,
    });

    await expect(client.call('getUser', { id: 'missing' })).rejects.toMatchObject({
      name: 'HttpStatusError',
      response,
    } satisfies Partial<HttpStatusError>);
    expect(response.headers.get('x-request-id')).toBe('req-7');
    expect(await response.text()).toBe('not found');
  });

  it('exposes unvalidated raw responses and forwards cancellation', async () => {
    const controller = new AbortController();
    const fetch = vi.fn<typeof globalThis.fetch>(async (_input, init) => {
      expect(init?.signal).toBe(controller.signal);
      return new Response('raw', { status: 202 });
    });
    const client = http.client({ baseUrl: 'http://example.test', fetch });
    const response = await client.get('/raw', { signal: controller.signal });

    expect(response.status).toBe(202);
    expect(await response.text()).toBe('raw');
  });

  it('supports operations without path parameters', async () => {
    const client = http.client({
      baseUrl: 'http://example.test',
      contract,
      fetch: async () => Response.json('ok'),
    });

    expect(await client.call('health')).toBe('ok');
  });
});
