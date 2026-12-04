import { describe, expect, it } from 'vitest';
import { CycleError, plan } from '../../src/graph';
import { ref } from '../../src/resources';
import type { Ref, Resource } from '../../src/resources';

function resource(inputs: Record<string, string | Ref> = {}): Resource {
  return {
    kind: 'test',
    config: {},
    inputs,
    provider: {
      kind: 'test',
      ownership: 'borrowed',
      outputs: ['url'],
      async acquire() {
        throw new Error('not called');
      },
    },
  };
}

describe('resource graph', () => {
  it('orders dependencies and preserves declaration order within levels', () => {
    const base = resource();
    const first = resource({ url: ref(base, 'url') });
    const second = resource({ url: ref(base, 'url') });
    expect(plan({ first, base, second, independent: resource() })).toEqual([
      ['base', 'independent'],
      ['first', 'second'],
    ]);
  });
  it('reports the full cycle', () => {
    const aInputs: Record<string, string | Ref> = {};
    const bInputs: Record<string, string | Ref> = {};
    const a = resource(aInputs);
    const b = resource(bInputs);
    aInputs.url = ref(b, 'url');
    bInputs.url = ref(a, 'url');
    expect(() => plan({ a, b })).toThrow(CycleError);
    expect(() => plan({ a, b })).toThrow('a -> b -> a');
  });
  it('rejects unknown resources and outputs before acquisition', () => {
    const base = resource();
    expect(() => plan({ user: resource({ url: ref(base, 'url') }) })).toThrow('user');
    expect(() => plan({ base, user: resource({ url: ref(base, 'missing') }) })).toThrow(
      'base.missing',
    );
  });
});
