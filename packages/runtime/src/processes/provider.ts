import { Effect, Result } from 'effect';
import type { Provider } from '../resources';
import { spawnService, stopService } from './child';
import type { ServiceProcess } from './model';
import { waitForReady } from './readiness';

export const processProvider: Provider<ServiceProcess, { url: string }> = {
  kind: 'process',
  ownership: 'owned',
  outputs: ['url'],
  async acquire(config, inputs) {
    const child = spawnService({ ...config, env: inputs }, {});
    const outputs = { url: '' };
    return {
      outputs,
      failed: child.stopped.then((error) => {
        throw error;
      }),
      async ready(signal) {
        const outcome = await Effect.runPromise(Effect.result(waitForReady(child, config)), {
          signal,
        }).catch((error: unknown) => {
          if (signal.aborted) throw signal.reason;
          throw error;
        });
        if (Result.isFailure(outcome)) throw outcome.failure;
        outputs.url = outcome.success;
      },
      async release() {
        const outcome = await Effect.runPromise(Effect.result(stopService(child)));
        if (Result.isFailure(outcome)) throw outcome.failure;
      },
    };
  },
};
