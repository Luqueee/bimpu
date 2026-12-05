import { randomUUID } from 'node:crypto';
import { connect, createServer } from 'node:net';
import type {
  ContainerConformanceCheck,
  ContainerConformanceOptions,
  ContainerRuntime,
  ContainerSpec,
} from './model';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

function connectOnce(host: string, port: number): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const socket = connect({ host, port });
    socket.setTimeout(1000, () => socket.destroy(new Error('Connection timed out')));
    socket.once('connect', () => {
      socket.destroy();
      resolve();
    });
    socket.once('error', reject);
  });
}

function retryDelay(): Promise<void> {
  return new Promise<void>((resolve) => setTimeout(resolve, 100));
}

async function reachable(host: string, port: number, deadline = Date.now() + 10000): Promise<void> {
  try {
    await connectOnce(host, port);
  } catch (error) {
    if (Date.now() >= deadline) throw error;
    await retryDelay();
    await reachable(host, port, deadline);
  }
}

function lifecycleCheck(runtime: ContainerRuntime, image: string): ContainerConformanceCheck {
  return {
    name: 'ports, labels, exec and idempotent removal',
    async run() {
      const label = { key: 'luqu.conformance', value: randomUUID() };
      const spec: ContainerSpec = {
        image,
        labels: { [label.key]: label.value },
        ports: [8080],
        command: ['httpd', '-f', '-p', '8080'],
      };
      const signal = new AbortController().signal;
      const container = await runtime.run(spec, signal);
      try {
        const port = container.ports[8080];
        if (port === undefined || port <= 0 || port === 8080)
          throw new Error('Expected a random host port');
        await reachable(container.host, port);
        assert(
          (await runtime.listByLabel(label)).includes(container.id),
          'Container label was not applied',
        );
        const result = await container.exec(['sh', '-c', 'printf conformance; exit 7'], signal);
        assert(
          result.exitCode === 7 && result.stdout === 'conformance',
          'Exec did not return stdout and exit code',
        );
      } finally {
        await container.remove(signal);
        await container.remove(signal);
      }
      assert(
        !(await runtime.listByLabel(label)).includes(container.id),
        'Container was not removed',
      );
    },
  };
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No free TCP port');
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return address.port;
}

function pinnedCheck(runtime: ContainerRuntime, image: string): ContainerConformanceCheck {
  return {
    name: 'pinned host port',
    async run() {
      const port = await freePort();
      const signal = new AbortController().signal;
      const container = await runtime.run(
        {
          image,
          labels: {},
          ports: [8080],
          hostPorts: { 8080: port },
          command: ['sleep', '60'],
        },
        signal,
      );
      try {
        assert(container.ports[8080] === port, `Expected pinned host port ${port}`);
      } finally {
        await container.remove(signal);
      }
    },
  };
}

function abortCheck(runtime: ContainerRuntime, image: string): ContainerConformanceCheck {
  return {
    name: 'aborted run leaves no labeled container',
    async run() {
      const label = { key: 'luqu.conformance', value: randomUUID() };
      const controller = new AbortController();
      const pending = runtime.run(
        { image, labels: { [label.key]: label.value }, ports: [], command: ['sleep', '60'] },
        controller.signal,
      );
      controller.abort(new Error('conformance abort'));
      let succeeded = false;
      try {
        const container = await pending;
        succeeded = true;
        await container.remove(new AbortController().signal);
      } catch {
        /* expected cancellation */
      }
      assert(!succeeded, 'Aborted run resolved');
      assert(
        (await runtime.listByLabel(label)).length === 0,
        'Aborted run leaked a labeled container',
      );
    },
  };
}

/**
 * The checks every {@link ContainerRuntime} must pass: labels, random and pinned ports, exec,
 * idempotent removal and leaving nothing behind when a run is aborted.
 *
 * @param runtime - The runtime under test.
 * @param options - The image to run.
 * @returns Checks to run one by one from your test runner; they need a real platform.
 * @remarks Pinned ports can collide across sessions; the default random port avoids this.
 * @example
 * ```ts
 * for (const check of runContainerConformance(docker())) it(check.name, () => check.run());
 * ```
 */
export function runContainerConformance(
  runtime: ContainerRuntime,
  options: ContainerConformanceOptions = {},
): readonly ContainerConformanceCheck[] {
  const image = options.image ?? 'busybox:1.36';
  return [lifecycleCheck(runtime, image), abortCheck(runtime, image), pinnedCheck(runtime, image)];
}
