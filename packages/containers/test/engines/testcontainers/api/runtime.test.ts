import { beforeEach, expect, it, vi } from 'vitest';
import { createRuntime } from '../../../../src/engines/testcontainers/api/runtime';

const state = vi.hoisted(() => ({
  bindings: {},
  env: {},
  labels: {},
  command: new Array<string>(),
  started: false,
  removed: false,
  fail: false,
  abort: () => {},
}));

vi.mock('testcontainers', () => {
  class GenericContainer {
    protected hostConfig: { PortBindings: object } = { PortBindings: {} };
    withEnvironment(env: object) {
      state.env = env;
      return this;
    }
    withLabels(labels: object) {
      state.labels = labels;
      return this;
    }
    withExposedPorts(..._ports: unknown[]) {
      return this;
    }
    withWaitStrategy(_strategy: unknown) {
      return this;
    }
    withCommand(command: string[]) {
      state.command = command;
      return this;
    }
    async start() {
      state.bindings = this.hostConfig.PortBindings;
      state.started = true;
      await Promise.resolve();
      state.abort?.();
      if (state.fail) throw new Error('failed secret');
      return { getId: () => 'id', getMappedPort: (port: number) => (port === 80 ? 12345 : 23456) };
    }
  }
  const dockerode = {
    listContainers: async () =>
      state.started && !state.removed ? [{ Id: 'id', Labels: state.labels }] : [],
    getContainer: () => ({
      logs: async () => Buffer.from([1, 0, 0, 0, 0, 0, 0, 2, 111, 107]),
      remove: async () => {
        state.removed = true;
      },
    }),
  };
  return {
    GenericContainer,
    Wait: { forAll: () => ({}) },
    getContainerRuntimeClient: async () => ({ container: { dockerode } }),
  };
});

const runtime = createRuntime(() => import('testcontainers'));
const spec = {
  image: 'image',
  env: { PASSWORD: 'secret' },
  labels: { project: 'demo' },
  ports: [80, 81],
  hostPorts: { 81: 23456 },
  command: ['sleep', '60'],
};

beforeEach(() => {
  state.started = false;
  state.removed = false;
  state.fail = false;
  state.abort = () => {};
});

it('binds random and pinned ports on loopback and passes configuration', async () => {
  const container = await runtime.run(spec, new AbortController().signal);
  expect(state.bindings).toEqual({
    '80/tcp': [{ HostIp: '127.0.0.1', HostPort: '0' }],
    '81/tcp': [{ HostIp: '127.0.0.1', HostPort: '23456' }],
  });
  expect(container.ports).toEqual({ 80: 12345, 81: 23456 });
  expect(state.env).toEqual(spec.env);
  expect(state.labels).toMatchObject(spec.labels);
  expect(state.command).toEqual(spec.command);
  expect(await container.logs()).toBe('ok');
});

it('cleans up after abort during start', async () => {
  const controller = new AbortController();
  state.abort = () => controller.abort(new Error('aborted'));
  await expect(runtime.run(spec, controller.signal)).rejects.toThrow('aborted');
  expect(state.removed).toBe(true);
});

it('cleans up failed starts and reports pinned ports without env values', async () => {
  state.fail = true;
  const error = await runtime
    .run(spec, new AbortController().signal)
    .catch((cause: unknown) => cause);
  expect(error).toBeInstanceOf(Error);
  if (!(error instanceof Error)) throw new Error('Expected an error');
  expect(error.message).toBe('Docker run failed for host port(s) 23456');
  expect(String(error.cause)).not.toContain('secret');
  expect(state.removed).toBe(true);
});
