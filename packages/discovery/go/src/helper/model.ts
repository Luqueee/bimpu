import type { DiscoveryMethod } from '@luqu/discovery';

export interface GoSourceOptions {
  readonly root: string;
  readonly analyzer?: string;
  readonly operations: readonly {
    readonly id: string;
    readonly path: string;
    readonly method?: DiscoveryMethod;
  }[];
}
