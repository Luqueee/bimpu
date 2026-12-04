import type ts from 'typescript';
import type { DiscoveryMethod } from '@luqu/discovery';

export interface FastifySourceOptions {
  readonly root: string;
  readonly entry: string;
  readonly operations: readonly {
    readonly id: string;
    readonly path: string;
    readonly method?: DiscoveryMethod;
  }[];
}

export interface FastifySourceConfig extends FastifySourceOptions {
  readonly kind: 'fastify';
}

export interface FastifyRoute {
  readonly registration: ts.CallExpression;
  readonly options?: ts.ObjectLiteralExpression;
}
