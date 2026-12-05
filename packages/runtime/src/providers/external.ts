import type { Provider, Resource } from '../resources';

/** Infrastructure that already exists: Luqu reads its outputs and never starts, resets or removes it. */
export function external<const O extends Record<string, string>>(outputs: O): Resource<O, O> {
  const provider: Provider<O, O> = {
    kind: 'external',
    ownership: 'borrowed',
    outputs: Object.keys(outputs),
    async acquire(config) {
      return { outputs: config, ready: async () => {}, release: async () => {} };
    },
  };
  return { kind: 'external', provider, config: outputs, inputs: {} };
}
