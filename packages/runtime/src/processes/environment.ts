import { ResourceError, withSession } from '../execution';
import { ref } from '../resources';
import type { Ref, Resource } from '../resources';
import type { ServiceProcess } from './model';
import { orderServices } from './order';
import { processProvider } from './provider';

function environment(services: Readonly<Record<string, ServiceProcess>>): Record<string, Resource> {
  orderServices(services);
  const resources: Record<string, Resource> = {};
  const allInputs = new Map<string, Record<string, string | Ref>>();
  for (const [id, service] of Object.entries(services)) {
    const inputs: Record<string, string | Ref> = {};
    allInputs.set(id, inputs);
    resources[id] = { kind: 'process', provider: processProvider, config: service, inputs };
  }
  for (const [id, service] of Object.entries(services)) {
    const inputs = allInputs.get(id);
    if (!inputs) throw new Error(`Unknown service ${id}`);
    for (const [name, value] of Object.entries(service.env ?? {})) {
      if (typeof value === 'string') {
        inputs[name] = value;
        continue;
      }
      const target = resources[value.service];
      if (!target) throw new Error(`Missing service dependency: ${value.service}`);
      inputs[name] = ref(target, 'url');
    }
  }
  return resources;
}

/**
 * Runs `use` once every service is ready, then stops them in reverse startup order.
 *
 * This is the service-only entry point behind `luqu test`; for databases, containers and
 * references between resources use `withSession`.
 *
 * @param services - Processes by name; `env: { X: { service: 'other' } }` starts `other` first and
 * passes its URL.
 * @param use - Work to run, given the URL of every service by name.
 * @param signal - Cancels the start and stops what had started.
 * @returns What `use` returned.
 * @throws If a service does not become ready (the message names it), exits early, references a
 * missing service, or the references form a loop; services already started are stopped.
 */
export async function withEnvironment<TResult>(
  services: Readonly<Record<string, ServiceProcess>>,
  use: (urls: Readonly<Record<string, string>>) => Promise<TResult>,
  signal?: AbortSignal,
): Promise<TResult> {
  let running = false;
  try {
    return await withSession(
      environment(services),
      async (session) => {
        running = true;
        const urls: Record<string, string> = {};
        Object.setPrototypeOf(urls, null);
        for (const [id, output] of Object.entries(session.outputs)) {
          if (output.url !== undefined) urls[id] = output.url;
        }
        return use(urls);
      },
      { ...(signal ? { signal } : {}), concurrency: 1 },
    );
  } catch (error) {
    if (!(error instanceof ResourceError)) throw error;
    const cause =
      error.phase === 'ready' && !running
        ? new Error(
            `Service ${error.id} did not reach readiness: ${error.cause instanceof Error ? error.cause.message : String(error.cause)}`,
            { cause: error.cause },
          )
        : error.cause;
    if (error.phase === 'release')
      throw new AggregateError(
        [cause, ...error.cleanup.map((item) => item.cause)],
        'Environment cleanup failed',
        { cause: error },
      );
    if (error.cleanup.length)
      throw new AggregateError(
        [cause, ...error.cleanup.map((item) => item.cause)],
        'Environment failed and cleanup failed',
        { cause: error },
      );
    throw cause;
  }
}
