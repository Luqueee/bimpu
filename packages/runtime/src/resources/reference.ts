import type { Ref, Resource } from './model';

export function ref<O extends Record<string, string>, C, K extends keyof NoInfer<O> & string>(
  resource: Resource<O, C>,
  output: K,
): Ref<K> {
  return { type: 'luqu.ref', resource, output };
}
