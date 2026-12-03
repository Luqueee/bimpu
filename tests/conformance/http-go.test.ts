import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateClient, importOpenApi, writeGenerated } from '@bimpu/compiler';
import { http, HttpStatusError, HttpValidationError } from '@bimpu/http';
import type { StandardSchemaV1 } from '@standard-schema/spec';

const responseSchema: StandardSchemaV1<unknown, { readonly id: string; readonly name: string }> = {
  '~standard': {
    version: 1,
    vendor: 'bimpu-go-conformance',
    validate(value) {
      if (typeof value !== 'object' || value === null)
        return { issues: [{ message: 'Expected user object' }] };
      if (
        !('id' in value) ||
        typeof value.id !== 'string' ||
        !('name' in value) ||
        typeof value.name !== 'string'
      ) {
        return { issues: [{ message: 'Expected string id and name' }] };
      }
      return { value: { id: value.id, name: value.name } };
    },
  },
};

let server: ChildProcess | undefined;
let baseUrl = '';
let fixtureDirectory = '';

async function reservePort(): Promise<number> {
  const listener = createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const address = listener.address();
  if (!address || typeof address === 'string') throw new Error('Could not reserve a fixture port');
  listener.close();
  await once(listener, 'close');
  return address.port;
}

async function executeGoConformance(): Promise<void> {
  const contract = http.define({
    getUser: {
      method: 'GET',
      path: '/users/:id',
      params: {
        '~standard': {
          version: 1,
          vendor: 'bimpu-go-conformance',
          validate(value: unknown) {
            if (
              typeof value === 'object' &&
              value !== null &&
              'id' in value &&
              typeof value.id === 'string' &&
              /^[a-z0-9-]+$/.test(value.id)
            ) {
              return { value: { id: value.id } };
            }
            return { issues: [{ message: 'Expected id' }] };
          },
        },
      },
      response: responseSchema,
    },
  });
  const client = http.client({ baseUrl, contract });
  const fixture = fileURLToPath(new URL('../fixtures/http-go/', import.meta.url));
  const generatedDirectory = mkdtempSync(fileURLToPath(new URL('./generated-', import.meta.url)));
  try {
    const imported = await importOpenApi(join(fixture, 'openapi.yaml'), { roots: [fixture] });
    const artifacts = await generateClient(imported);
    const operation = Object.keys(artifacts.files).find((path) => path.startsWith('operations/'));
    if (!operation) throw new Error('Generated Go fixture has no operation');
    await writeGenerated(imported, generatedDirectory);
    const bundle = join(generatedDirectory, 'client.mjs');
    execFileSync('bun', [
      'build',
      join(generatedDirectory, operation),
      '--target=node',
      '--packages=external',
      '--outfile',
      bundle,
    ]);
    const require = createRequire(import.meta.resolve('@bimpu/compiler'));
    const ajvDirectory = dirname(dirname(require.resolve('ajv/dist/2020.js')));
    mkdirSync(join(generatedDirectory, 'node_modules'));
    symlinkSync(ajvDirectory, join(generatedDirectory, 'node_modules', 'ajv'), 'dir');
    const runner = join(generatedDirectory, 'runner.mjs');
    writeFileSync(
      runner,
      `
        import assert from 'node:assert/strict';
        import { HttpStatusError, HttpValidationError } from '@bimpu/http';
        import { createClient } from './client.mjs';
        const client = createClient({ baseUrl: ${JSON.stringify(baseUrl)} });
        assert.deepEqual(await client.getUser({ id: 'user-42' }), { id: 'user-42', name: 'Ada' });
        await assert.rejects(() => client.getUser({ id: 'malformed' }), HttpValidationError);
        await assert.rejects(() => client.getUser({ id: 'missing' }), HttpStatusError);
        await assert.rejects(() => client.getUser({ id: 'INVALID' }), HttpValidationError);
      `,
    );
    execFileSync('node', [runner]);
    await expect(client.call('getUser', { id: 'user-42' })).resolves.toEqual({
      id: 'user-42',
      name: 'Ada',
    });
    await expect(client.call('getUser', { id: 'malformed' })).rejects.toBeInstanceOf(
      HttpValidationError,
    );
    await expect(client.call('getUser', { id: 'missing' })).rejects.toBeInstanceOf(HttpStatusError);
    await expect(client.call('getUser', { id: 'INVALID' })).rejects.toBeInstanceOf(
      HttpValidationError,
    );
  } finally {
    rmSync(generatedDirectory, { recursive: true, force: true });
  }

  const missing = await client.get('/missing');
  expect(missing.status).toBe(404);
  expect(await missing.text()).toContain('not found');
}
describe('Go HTTP conformance', () => {
  beforeAll(async () => {
    const port = await reservePort();
    baseUrl = `http://127.0.0.1:${port}/`;
    fixtureDirectory = mkdtempSync(join(tmpdir(), 'bimpu-go-'));
    const executable = join(fixtureDirectory, 'http-fixture');
    const build = spawnSync('go', ['build', '-o', executable, '.'], {
      cwd: new URL('../fixtures/http-go/', import.meta.url),
      encoding: 'utf8',
    });
    if (build.status !== 0) throw new Error(`Go fixture build failed: ${build.stderr}`);
    server = spawn(executable, {
      env: { ...process.env, PORT: String(port) },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    if (!server.stdout) throw new Error('Go fixture stdout is unavailable');
    const result: unknown = await Promise.race([
      once(server.stdout, 'data'),
      once(server, 'exit').then(() => {
        throw new Error('Go HTTP fixture exited before becoming ready');
      }),
    ]);
    if (
      !Array.isArray(result) ||
      !(result[0] instanceof Buffer) ||
      !result[0].toString().startsWith('READY ')
    ) {
      throw new Error('Go HTTP fixture did not report readiness');
    }
  }, 35_000);

  afterAll(async () => {
    if (server && server.exitCode === null) {
      const exited = once(server, 'exit');
      server.kill('SIGTERM');
      await exited;
    }
    if (fixtureDirectory) rmSync(fixtureDirectory, { recursive: true, force: true });
  });
  it('executes a typed GET contract against the real Go producer', executeGoConformance, 35_000);
});
