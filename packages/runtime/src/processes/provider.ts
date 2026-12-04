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
        outputs.url = await waitForReady(child, config, signal);
      },
      async release() {
        await stopService(child);
      },
    };
  },
};
