import type { DiscoveryMethod } from '@luqu/discovery';

export interface GinSourceOptions {
  readonly root: string;
  readonly analyzer?: string;
  readonly operations: readonly {
    readonly id: string;
    readonly path: string;
    readonly method?: DiscoveryMethod;
  }[];
}

export interface GinSourceConfig extends GinSourceOptions {
  readonly kind: 'gin';
}
