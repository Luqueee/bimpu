import type { ContainerRuntime } from '@luqu/runtime';
import { createApiRuntime } from '../api';
import { createCliRuntime } from '../cli';
import type { DockerOptions } from './options';

/** Container runtime for Docker; the `luqu` object will register it as the `containers` capability. */
export function docker(options: DockerOptions = {}): ContainerRuntime {
  const via: string | undefined = options.via; // widened: JavaScript callers can pass anything
  if (options.via === 'api') return createApiRuntime(options.connection);
  if (options.via === undefined || options.via === 'cli')
    return createCliRuntime(options.binary === undefined ? {} : { binary: options.binary });
  throw new Error(`Unsupported docker transport: ${String(via)}`);
}
