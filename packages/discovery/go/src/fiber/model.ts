export interface FiberSourceOptions {
  readonly root: string;
  readonly analyzer?: string;
  readonly operations: readonly { readonly id: string; readonly path: string }[];
}

export interface FiberSourceConfig extends FiberSourceOptions {
  readonly kind: 'fiber';
}
