import type { ContainerRuntime } from '@luqu/runtime';
import type { TestcontainersLibrary } from './model';
import { createRuntime } from './runtime';

/** Loads the optional peer on first use, so importing `@luqu/containers` loads nothing. */
async function loadLibrary(): Promise<TestcontainersLibrary> {
  try {
    return await import('testcontainers');
  } catch (cause) {
    throw new Error('Install "testcontainers" to use testcontainers()', { cause });
  }
}

/** The runtime over the Testcontainers library, which is loaded only when it is used. */
export function createApiRuntime(): ContainerRuntime {
  return createRuntime(loadLibrary);
}
