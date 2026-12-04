import ts from 'typescript';
import type { JsonValue } from '@bimpu/contracts';
import { sourceError } from './errors';
import type { ExpressHandler, ExpressResponse, ExpressSchema, ExpressWire } from './model';
import { responseOf } from './responses';

type Binding = {
  readonly variable: string;
  readonly field: string;
  readonly node: ts.Node;
  readonly name: ts.Identifier;
};
type Guard = { readonly variable: string; readonly nonEmpty: boolean };

function reqBody(node: ts.Expression, request: string): boolean {
  return (
    ts.isPropertyAccessExpression(node) &&
    node.name.text === 'body' &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === request
  );
}

function bindingOf(node: ts.VariableDeclaration, request: string): Binding {
  const source = node.initializer;
  if (
    ts.isIdentifier(node.name) &&
    source &&
    ts.isPropertyAccessExpression(source) &&
    reqBody(source.expression, request)
  )
    return { variable: node.name.text, field: source.name.text, node: source, name: node.name };
  throw sourceError(
    'UNSUPPORTED_HANDLER',
    node,
    'Expected a constant bound to a request body field',
  );
}

function typeGuard(node: ts.Expression): string | undefined {
  if (
    !ts.isBinaryExpression(node) ||
    node.operatorToken.kind !== ts.SyntaxKind.ExclamationEqualsEqualsToken
  )
    return undefined;
  if (
    ts.isTypeOfExpression(node.left) &&
    ts.isIdentifier(node.left.expression) &&
    ts.isStringLiteral(node.right) &&
    node.right.text === 'string'
  )
    return node.left.expression.text;
  return undefined;
}

function rejectsEmpty(node: ts.Expression, variable: string): boolean {
  return (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken &&
    ts.isIdentifier(node.left) &&
    node.left.text === variable &&
    ts.isStringLiteral(node.right) &&
    node.right.text === ''
  );
}

function readGuard(node: ts.Expression): Guard | undefined {
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.BarBarToken) {
    const variable = typeGuard(node.left);
    return variable && rejectsEmpty(node.right, variable)
      ? { variable, nonEmpty: true }
      : undefined;
  }
  const variable = typeGuard(node);
  return variable ? { variable, nonEmpty: false } : undefined;
}

function bodyOf(
  bindings: readonly Binding[],
  guards: ReadonlyMap<string, Guard>,
): ExpressSchema | undefined {
  const first = bindings[0];
  if (!first) return undefined;
  const fields = new Map<string, JsonValue>();
  for (const binding of bindings) {
    const guard = guards.get(binding.variable);
    if (!guard)
      throw sourceError('BODY_SCHEMA_UNKNOWN', binding.node, `Cannot prove body.${binding.field}`);
    if (binding.field === '__proto__' || fields.has(binding.field))
      throw sourceError(
        'BODY_SCHEMA_UNKNOWN',
        binding.node,
        'Duplicate or unsupported request property',
      );
    fields.set(
      binding.field,
      guard.nonEmpty ? { type: 'string', minLength: 1 } : { type: 'string' },
    );
  }
  return {
    node: first.node,
    schema: {
      type: 'object',
      properties: Object.fromEntries(fields),
      required: [...fields.keys()],
    },
  };
}

function handlerParts(handler: ExpressHandler): {
  request: string;
  response: string;
  body: ts.ConciseBody;
} {
  const [request, response] = handler.parameters;
  const { body } = handler;
  if (
    handler.parameters.length !== 2 ||
    !request ||
    !response ||
    !ts.isIdentifier(request.name) ||
    !ts.isIdentifier(response.name) ||
    !body
  )
    throw sourceError(
      'UNSUPPORTED_HANDLER',
      handler,
      'Expected a handler with request and response parameters',
    );
  return { request: request.name.text, response: response.name.text, body };
}

function applyGuard(
  statement: ts.IfStatement,
  context: { response: string; checker: ts.TypeChecker },
  guards: Map<string, Guard>,
  responses: ExpressResponse[],
): void {
  if (statement.elseStatement)
    throw sourceError('UNSUPPORTED_HANDLER', statement, 'Else branches are unsupported');
  const rejection = responseOf(
    statement.thenStatement,
    context.response,
    new Set(guards.keys()),
    context.checker,
  );
  if (rejection.status < 400)
    throw sourceError('UNSUPPORTED_HANDLER', statement, 'Expected an early HTTP rejection');
  const guard = readGuard(statement.expression);
  if (!guard)
    throw sourceError(
      'BODY_SCHEMA_UNKNOWN',
      statement.expression,
      'Cannot prove the request from this guard',
    );
  if (!guards.get(guard.variable)?.nonEmpty) guards.set(guard.variable, guard);
  responses.push(rejection);
}

function provenArgument(
  argument: ts.Expression,
  checker: ts.TypeChecker,
  bindings: readonly Binding[],
  guards: ReadonlyMap<string, Guard>,
): boolean {
  return (
    ts.isIdentifier(argument) &&
    guards.has(argument.text) &&
    bindings.some(
      (binding) =>
        binding.variable === argument.text &&
        checker.getSymbolAtLocation(binding.name) === checker.getSymbolAtLocation(argument),
    )
  );
}

function importedFunction(checker: ts.TypeChecker, expression: ts.Identifier): boolean {
  const callee = checker.getSymbolAtLocation(expression);
  if (!callee?.declarations?.some(ts.isImportSpecifier)) return false;
  const target = checker.getAliasedSymbol(callee).valueDeclaration;
  return !!target && ts.isFunctionDeclaration(target);
}

function businessCall(
  statement: ts.Statement,
  checker: ts.TypeChecker,
  bindings: readonly Binding[],
  guards: ReadonlyMap<string, Guard>,
): boolean {
  if (!ts.isExpressionStatement(statement) || !ts.isAwaitExpression(statement.expression))
    return false;
  const call = statement.expression.expression;
  if (!ts.isCallExpression(call) || !ts.isIdentifier(call.expression) || !call.arguments.length)
    return false;
  if (!importedFunction(checker, call.expression)) return false;
  return call.arguments.every((argument) => provenArgument(argument, checker, bindings, guards));
}

export function analyzeWire(handler: ExpressHandler, checker: ts.TypeChecker): ExpressWire {
  const { request, response, body: handlerBody } = handlerParts(handler);
  if (!ts.isBlock(handlerBody))
    return { responses: [responseOf(handlerBody, response, new Set(), checker)] };
  const block = handlerBody;
  const terminal = block.statements.at(-1);
  if (!terminal) throw sourceError('UNSUPPORTED_HANDLER', block, 'Expected a final JSON response');
  const bindings: Binding[] = [];
  const guards = new Map<string, Guard>();
  const responses: ExpressResponse[] = [];
  for (const statement of block.statements.slice(0, -1)) {
    if (ts.isVariableStatement(statement) && statement.declarationList.flags & ts.NodeFlags.Const) {
      bindings.push(
        ...statement.declarationList.declarations.map((item) => bindingOf(item, request)),
      );
      continue;
    }
    if (ts.isIfStatement(statement)) {
      applyGuard(statement, { response, checker }, guards, responses);
      continue;
    }
    if (businessCall(statement, checker, bindings, guards)) continue;
    throw sourceError(
      'UNSUPPORTED_HANDLER',
      statement,
      'Unsupported statement before the final response',
    );
  }
  const body = bodyOf(bindings, guards);
  responses.push(responseOf(terminal, response, new Set(guards.keys()), checker));
  if (new Set(responses.map(({ status }) => status)).size !== responses.length)
    throw sourceError(
      'RESPONSE_SCHEMA_UNKNOWN',
      handler,
      'Multiple responses have the same status',
    );
  return { ...(body ? { body } : {}), responses };
}
