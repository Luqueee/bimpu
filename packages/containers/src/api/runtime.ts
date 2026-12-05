import { randomUUID } from 'node:crypto';
import type { ContainerRuntime, ContainerSpec, RunningContainer } from '@luqu/runtime';
import { validateHostPorts } from '@luqu/runtime';
import type { DockerClient } from './client';

function running(
  client: DockerClient,
  id: string,
  ports: Readonly<Record<number, number>>,
): RunningContainer {
  return {
    id,
    ports,
    host: '127.0.0.1',
    async exec(command, signal) {
      signal.throwIfAborted();
      try {
        return await client.exec(id, command, signal);
      } catch (cause) {
        if (signal.aborted) throw signal.reason;
        throw new Error('Docker exec failed', { cause });
      }
    },
    async logs() {
      try {
        return await client.logs(id);
      } catch (cause) {
        throw new Error('Docker logs failed', { cause });
      }
    },
    async remove(signal) {
      signal.throwIfAborted();
      try {
        await client.remove(id);
      } catch (cause) {
        throw new Error('Docker remove failed', { cause });
      }
    },
  };
}

async function run(
  client: DockerClient,
  spec: ContainerSpec,
  signal: AbortSignal,
): Promise<RunningContainer> {
  signal.throwIfAborted();
  validateHostPorts(spec);
  const name = `luqu-${randomUUID()}`;
  let id: string | undefined;
  let creating = false;
  try {
    if (!(await client.imageExists(spec.image))) await client.pull(spec.image, signal);
    signal.throwIfAborted();
    creating = true;
    id = await client.create(spec, name);
    signal.throwIfAborted();
    await client.start(id);
    signal.throwIfAborted();
    const ports = await client.ports(id, spec.ports);
    signal.throwIfAborted();
    return running(client, id, ports);
  } catch (cause) {
    if (creating) await client.remove(id ?? name);
    if (signal.aborted) throw signal.reason;
    const ports = Object.values(spec.hostPorts ?? {});
    throw new Error(
      ports.length ? `Docker run failed for host port(s) ${ports.join(', ')}` : 'Docker run failed',
      { cause },
    );
  }
}

/** Injects a client for the runtime without connecting eagerly. */
export function createRuntime(load: () => Promise<DockerClient>): ContainerRuntime {
  return {
    async run(spec, signal) {
      signal.throwIfAborted();
      return run(await load(), spec, signal);
    },
    async listByLabel(label) {
      const client = await load();
      try {
        return await client.listByLabel(label);
      } catch (cause) {
        throw new Error('Docker list failed', { cause });
      }
    },
  };
}
