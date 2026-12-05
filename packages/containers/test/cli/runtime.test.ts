import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createCliRuntime } from '../../src/cli';

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

function decodeCall(value: unknown): readonly string[] {
  if (!Array.isArray(value) || !value.every((item): item is string => typeof item === 'string'))
    throw new Error('Expected a list of strings');
  return value;
}

async function fakeDocker(): Promise<{
  binary: string;
  calls: () => Promise<readonly (readonly string[])[]>;
}> {
  const dir = await mkdtemp(join(tmpdir(), 'luqu-docker-'));
  directories.push(dir);
  const log = join(dir, 'calls');
  const binary = join(dir, 'docker');
  const script = `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(args) + '\\n');
switch (args[0]) {
  case 'run': console.log('container-id'); break;
  case 'port': console.log('127.0.0.1:49153'); break;
  case 'exec': process.stdout.write('hello'); process.exitCode = 7; break;
  case 'logs': console.log('logs'); break;
  case 'rm': console.error('Error: No such container'); process.exitCode = 1; break;
  case 'ps': console.error('daemon unavailable'); process.exitCode = 1; break;
}
`;
  await writeFile(binary, script, { mode: 0o755 });
  return {
    binary,
    async calls(): Promise<readonly (readonly string[])[]> {
      return (await readFile(log, 'utf8'))
        .trim()
        .split('\n')
        .map((line) => decodeCall(JSON.parse(line)));
    },
  };
}

describe('Docker CLI runtime', () => {
  it('passes arguments without a shell and implements lifecycle operations', async () => {
    const fake = await fakeDocker();
    const runtime = createCliRuntime({ binary: fake.binary });
    const signal = new AbortController().signal;
    const container = await runtime.run(
      {
        image: 'image',
        labels: { owner: 'a b' },
        ports: [80],
        env: { KEY: '$(touch bad)' },
        command: ['arg; echo bad'],
      },
      signal,
    );
    expect(container.host).toBe('127.0.0.1');
    expect(container.ports[80]).toBe(49153);
    expect(await container.exec(['false'], signal)).toEqual({ exitCode: 7, stdout: 'hello' });
    expect(await container.logs()).toBe('logs\n');
    await container.remove(signal);
    await container.remove(signal);
    const calls = await fake.calls();
    expect(calls[0]?.slice(0, 3)).toEqual(['run', '-d', '--name']);
    expect(calls[0]?.slice(4)).toEqual([
      '--label',
      'owner=a b',
      '-p',
      '127.0.0.1::80',
      '-e',
      'KEY=$(touch bad)',
      'image',
      'arg; echo bad',
    ]);
    expect(calls.slice(1)).toEqual([
      ['port', 'container-id', '80/tcp'],
      ['exec', 'container-id', 'false'],
      ['logs', 'container-id'],
      ['rm', '-f', 'container-id'],
      ['rm', '-f', 'container-id'],
    ]);
    await expect(runtime.listByLabel({ key: 'owner', value: 'a b' })).rejects.toThrow(
      'daemon unavailable',
    );
  });

  it('removes the unique name after cancellation during run', async () => {
    const fake = await fakeDocker();
    const controller = new AbortController();
    const reason = new Error('cancelled');
    const pending = createCliRuntime({ binary: fake.binary }).run(
      { image: 'image', ports: [], labels: { owner: 'test' } },
      controller.signal,
    );
    controller.abort(reason);
    await expect(pending).rejects.toBe(reason);
    const calls = await fake.calls();
    expect(calls[1]).toEqual(['rm', '-f', calls[0]?.[3]]);
  });
});
