import { resolve } from 'node:path';
import type { PortableHttpContract } from '@luqu/contracts';
import { defineSourceAdapter } from '@luqu/discovery';
import type { ContractImporter, ImportResult } from '@luqu/discovery';
import { Effect, Schema } from 'effect';
import { loadProject } from '../../project';
import { fastifyFingerprint } from './cache/fingerprint';
import { FastifySourceError } from './errors';
import type { FastifySourceConfig, FastifySourceOptions } from './model';
import { portable } from './portable';
import { selectRoute } from './routes';

function importSource(input: FastifySourceOptions): PortableHttpContract {
  const ids = new Set<string>();
  const routes = new Set<string>();
  for (const operation of input.operations) {
    if (
      !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(operation.id) ||
      ['raw', 'result'].includes(operation.id) ||
      ids.has(operation.id)
    )
      throw new FastifySourceError(
        'INVALID_OPERATION',
        `Invalid or duplicate operation id ${operation.id}`,
      );
    ids.add(operation.id);
    const key = `${operation.method ?? 'POST'} ${operation.path}`;
    if (routes.has(key))
      throw new FastifySourceError('INVALID_OPERATION', `Duplicate operation ${key}`);
    routes.add(key);
  }
  const project = loadProject(input, (code, message) => new FastifySourceError(code, message));
  return portable(
    project,
    input.operations.map((selection) => ({ selection, route: selectRoute(project, selection) })),
  );
}

export const fastifySourceImporter = {
  id: 'luqu.fastify-source',
  version: '1',
  sourceFormat: 'fastify-source',
  requiredCapabilities: ['filesystem.read'],
  load: (options) =>
    Effect.runPromise(
      Effect.try({
        try: () => ({ contract: importSource(options), diagnostics: [] }),
        catch: (cause) =>
          cause instanceof FastifySourceError
            ? cause
            : new FastifySourceError('FASTIFY_IMPORT_FAILED', 'Could not load Fastify source', {
                cause,
              }),
      }),
    ),
} satisfies ContractImporter<FastifySourceOptions, Promise<ImportResult<PortableHttpContract>>>;

const sourceSchema = Schema.Struct({
  kind: Schema.Literal('fastify'),
  root: Schema.String,
  entry: Schema.String,
  operations: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      path: Schema.String,
      method: Schema.optionalKey(Schema.Literals(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])),
    }),
  ),
});
const decode = Schema.decodeUnknownSync(sourceSchema, { onExcessProperty: 'error' });
export const fastifySourceAdapter = defineSourceAdapter<FastifySourceConfig, PortableHttpContract>({
  kind: 'fastify',
  version: '1',
  decode,
  discover: (input, context) =>
    fastifySourceImporter.load({
      root: resolve(context.cwd, input.root),
      entry: input.entry,
      operations: input.operations,
    }),
  fingerprint: (input, context) => fastifyFingerprint(input, context.cwd),
});
