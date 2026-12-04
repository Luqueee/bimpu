export interface AcquireContext {
  readonly id: string;
  readonly session: string;
  readonly signal: AbortSignal;
}

export interface Lease<Outputs extends Record<string, string>> {
  readonly outputs: Outputs;
  readonly failed?: Promise<never>;
  ready(signal: AbortSignal): Promise<void>;
  release(signal: AbortSignal): Promise<void>;
}

export interface Provider<Config, Outputs extends Record<string, string>> {
  readonly kind: string;
  readonly ownership: 'owned' | 'borrowed';
  readonly outputs: readonly string[];
  acquire(
    config: Config,
    inputs: Readonly<Record<string, string>>,
    context: AcquireContext,
  ): Promise<Lease<Outputs>>;
}

export interface Resource<
  Outputs extends Record<string, string> = Record<string, string>,
  Config = unknown,
> {
  readonly kind: string;
  readonly provider: Provider<Config, Outputs>;
  readonly config: Config;
  readonly inputs: Readonly<Record<string, string | Ref>>;
}

export interface Ref<K extends string = string> {
  readonly resource: { readonly kind: string };
  readonly output: K;
  readonly type: 'luqu.ref';
}

export type Environment = Readonly<Record<string, Resource>>;
