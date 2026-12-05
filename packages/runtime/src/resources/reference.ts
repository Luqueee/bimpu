import type { Environment, Handle, Ref, Resource } from './model';

export function handle<O extends Record<string, string>>(binding: string): Handle<O> {
  return { type: 'luqu.handle', binding };
}

export function ref<O extends Record<string, string>, C, K extends keyof NoInfer<O> & string>(
  target: Resource<O, C> | Handle<O>,
  output: K,
): Ref<K> {
  if ('binding' in target) return { type: 'luqu.ref', binding: target.binding, output };
  return { type: 'luqu.ref', resource: target, output };
}

/** The environment key a reference points at, if the environment contains it. */
export function refTarget(
  input: Ref,
  ids: ReadonlyMap<object, string>,
  environment: Environment,
): string | undefined {
  if ('binding' in input)
    return Object.hasOwn(environment, input.binding) ? input.binding : undefined;
  return ids.get(input.resource);
}
