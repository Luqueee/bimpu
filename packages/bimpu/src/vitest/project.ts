import { inject, test, type TestAPI } from 'vitest';
import { bindClients, type ProjectSession } from '../client-manifest';

export interface BimpuProjects {}

declare module 'vitest' {
  interface ProvidedContext {
    bimpuSession?: ProjectSession;
  }
}

/**
 * Select a named project and its typed `clients` fixture.
 * Run the suite with `bimpu test`; `bimpu generate` prepares editor types without starting services.
 */
export function project<Name extends Extract<keyof BimpuProjects, string>>(
  name: Name,
): {
  readonly test: TestAPI<{ clients: BimpuProjects[Name] }>;
};
export function project(name: string): unknown {
  return {
    test: test.extend('clients', { scope: 'worker' }, () => {
      const session = inject('bimpuSession');
      if (!session) throw new Error('Use bimpu test to run a Bimpu project');
      return bindClients(name, session);
    }),
  };
}
