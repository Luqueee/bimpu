import type ts from 'typescript';

export interface FastifySourceOptions {
  readonly root: string;
  readonly entry: string;
  readonly operations: readonly {
    readonly id: string;
    readonly path: string;
    readonly method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  }[];
}

export interface FastifySourceConfig extends FastifySourceOptions {
  readonly kind: 'fastify';
}

export interface FastifyRoute {
  readonly registration: ts.CallExpression;
  readonly options?: ts.ObjectLiteralExpression;
}
