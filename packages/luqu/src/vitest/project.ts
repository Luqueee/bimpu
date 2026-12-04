import { inject, test, type TestAPI } from 'vitest';
import { bindClients, type ProjectSession } from '../client-manifest';

export interface LuquProjects {}

declare module 'vitest' {
  interface ProvidedContext {
    luquSession?: ProjectSession;
  }
}

/**
 * Select a named project and its typed `clients` fixture.
 * Run the suite with `luqu test`; `luqu generate` prepares editor types without starting services.
 */
export function project<Name extends Extract<keyof LuquProjects, string>>(
  name: Name,
): {
  readonly test: TestAPI<{ clients: LuquProjects[Name] }>;
};
export function project(name: string): unknown {
  return {
    test: test.extend('clients', { scope: 'worker' }, () => {
      const session = inject('luquSession');
      if (!session) throw new Error('Use luqu test to run a Luqu project');
      return bindClients(name, session);
    }),
  };
}
