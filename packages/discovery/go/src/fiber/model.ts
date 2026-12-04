import type { DiscoveryMethod } from '@luqu/discovery';

export interface FiberSourceOptions {
  readonly root: string;
  readonly analyzer?: string;
  readonly operations: readonly {
    readonly id: string;
    readonly path: string;
    readonly method?: DiscoveryMethod;
  }[];
}

export interface FiberSourceConfig extends FiberSourceOptions {
  readonly kind: 'fiber';
}
