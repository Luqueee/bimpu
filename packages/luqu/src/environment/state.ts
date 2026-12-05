import { handle } from '@luqu/runtime';
import type { Capabilities, Environment, Handle, Resource } from '@luqu/runtime';
import type { ScopeKind } from './bindings';

export interface ResourceEntry {
  readonly kind: 'resource';
  readonly build: (handles: Readonly<Record<string, Handle>>) => unknown;
  /** Adds `client` to what the test receives for this resource, built from its outputs. */
  readonly client?: (outputs: Readonly<Record<string, string>>) => Promise<unknown>;
}

export interface ValueEntry {
  readonly kind: 'value';
  readonly scope: ScopeKind;
  readonly needs: readonly string[];
  readonly build: (values: Readonly<Record<string, unknown>>) => unknown;
}

export type Entry = ResourceEntry | ValueEntry;

export interface State {
  readonly entries: ReadonlyMap<string, Entry>;
  readonly capabilities: Capabilities;
}

export const rank: Readonly<Record<ScopeKind, number>> = { session: 0, suite: 1, test: 2 };

export function isResource(value: unknown): value is Resource {
  return (
    typeof value === 'object' &&
    value !== null &&
    'provider' in value &&
    'inputs' in value &&
    'kind' in value
  );
}

/** Evaluates every resource definition, giving each the handles of the resources declared before it. */
export function environment(state: State): Environment {
  const handles: Record<string, Handle> = {};
  const result: Record<string, Resource> = {};
  for (const [name, entry] of state.entries) {
    if (entry.kind !== 'resource') continue;
    const built = entry.build({ ...handles });
    if (!isResource(built))
      throw new Error(
        `Binding "${name}" is a resource but its factory returned something else; pass { scope } to bind a value`,
      );
    result[name] = built;
    handles[name] = handle(name);
  }
  return result;
}
