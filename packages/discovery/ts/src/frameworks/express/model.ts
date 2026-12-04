import type ts from 'typescript';
import type { JsonValue } from '@luqu/contracts';

export interface ExpressSourceOptions {
  readonly root: string;
  readonly entry: string;
  readonly operation: { readonly id: string; readonly path: string };
}

export interface ExpressSourceConfig extends ExpressSourceOptions {
  readonly kind: 'express';
}

export interface ExpressProject {
  readonly root: string;
  readonly entry: ts.SourceFile;
  readonly files: readonly ts.SourceFile[];
  readonly checker: ts.TypeChecker;
}

export type ExpressHandler = ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression;

export interface ExpressRoute {
  readonly handler: ExpressHandler;
  readonly registration: ts.CallExpression;
  readonly jsonParser: boolean;
}

export interface ExpressSchema {
  readonly schema: JsonValue;
  readonly node: ts.Node;
}

export type ExpressResponse = ExpressSchema & { readonly status: number };

export interface ExpressWire {
  readonly body?: ExpressSchema;
  readonly responses: readonly ExpressResponse[];
}
