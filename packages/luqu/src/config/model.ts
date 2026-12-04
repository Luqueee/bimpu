import type { PortableHttpContract } from '@luqu/contracts';
import type { SourceAdapter } from '@luqu/discovery';
import type { FiberSourceConfig, GinSourceConfig } from '@luqu/discovery-go';
import type { ExpressSourceConfig, FastifySourceConfig } from '@luqu/discovery-ts';
import type { ServiceProcess } from '@luqu/runtime';

export interface LuquSources {
  readonly express: ExpressSourceConfig;
  readonly fastify: FastifySourceConfig;
  readonly fiber: FiberSourceConfig;
  readonly gin: GinSourceConfig;
}

export type ServiceSource = {
  readonly [K in keyof LuquSources]: { readonly kind: K } & LuquSources[K];
}[keyof LuquSources];

export interface ConfiguredProject {
  readonly include: readonly string[];
  readonly services: Readonly<
    Record<
      string,
      {
        readonly source: ServiceSource;
        readonly process: ServiceProcess;
        readonly openapi?: string;
      }
    >
  >;
}

export interface LuquConfig {
  readonly adapters?: readonly SourceAdapter<PortableHttpContract>[];
  readonly projects: Readonly<Record<string, ConfiguredProject>>;
}
