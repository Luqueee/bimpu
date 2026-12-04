import { inject, test, type TestAPI } from 'vitest';
import { bindClients, type ProjectSession } from '../client-manifest';

export interface LuqProjects {}

declare module 'vitest' {
  interface ProvidedContext {
    luqSession?: ProjectSession;
  }
}

/**
 * Select a named project and its typed `clients` fixture.
 * Run the suite with `luq test`; `luq generate` prepares editor types without starting services.
 */
export function project<Name extends Extract<keyof LuqProjects, string>>(
  name: Name,
): {
  readonly test: TestAPI<{ clients: LuqProjects[Name] }>;
};
export function project(name: string): unknown {
  return {
    test: test.extend('clients', { scope: 'worker' }, () => {
      const session = inject('luqSession');
      if (!session) throw new Error('Use luq test to run a Luq project');
      return bindClients(name, session);
    }),
  };
}
