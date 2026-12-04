import { createHash } from 'node:crypto';
import { relative, resolve } from 'node:path';
import type { PortableHttpContract, PortableSchema } from '@luqu/contracts';
import { Effect, Schema } from 'effect';
import { defineSourceAdapter } from '@luqu/discovery';
import type { ContractImporter, ImportResult } from '@luqu/discovery';
import { ExpressSourceError, sourceError } from './errors';
import type {
  ExpressProject,
  ExpressSchema,
  ExpressSourceConfig,
  ExpressSourceOptions,
} from './model';
import { loadProject } from './project';
import { selectRoute } from './routes';
import { analyzeWire } from './wire';
import { expressFingerprint } from './cache/fingerprint';

function sourceId(project: ExpressProject, file: string): string {
  return `root0/${relative(project.root, file).replaceAll('\\', '/')}`;
}

function portableSchema(project: ExpressProject, value: ExpressSchema): PortableSchema {
  const source = sourceId(project, value.node.getSourceFile().fileName);
  const pointer = `/express/${value.node.getStart()}`;
  return { id: `${source}#${pointer}`, source, pointer, schema: value.schema };
}

function importExpressSource(input: ExpressSourceOptions): PortableHttpContract {
  const { operation } = input;
  const project = loadProject(input);
  const route = selectRoute(project, operation.path);
  const wire = analyzeWire(route.handler, project.checker);
  if (wire.body && !route.jsonParser)
    throw sourceError(
      'BODY_SCHEMA_UNKNOWN',
      wire.body.node,
      'Cannot verify JSON parsing before the route',
    );
  const responses = wire.responses.map((response) => ({
    status: response.status,
    schema: portableSchema(project, response),
  }));
  const schemas = responses.map(({ schema }) => schema);
  const body = wire.body ? portableSchema(project, wire.body) : undefined;
  return {
    version: 1,
    protocol: 'http',
    sources: project.files
      .map((file) => ({
        id: sourceId(project, file.fileName),
        sha256: createHash('sha256').update(file.text).digest('hex'),
      }))
      .toSorted((left, right) => left.id.localeCompare(right.id)),
    schemas: body ? [...schemas, body] : schemas,
    operations: [
      {
        id: operation.id,
        method: 'POST',
        path: operation.path,
        parameters: [],
        ...(body ? { requestBody: { required: true, schema: body.id } } : {}),
        responses: responses.map(({ status, schema }) => ({ status, schema: schema.id })),
        source: sourceId(project, route.registration.getSourceFile().fileName),
        pointer: `/express/${route.registration.getStart()}`,
      },
    ],
  };
}

export const expressSourceImporter = {
  id: 'luqu.express-source',
  version: '1',
  sourceFormat: 'express-source',
  requiredCapabilities: ['filesystem.read'],
  load: (options) =>
    Effect.runPromise(
      Effect.try({
        try: () => ({ contract: importExpressSource(options), diagnostics: [] }),
        catch: (cause) =>
          cause instanceof ExpressSourceError
            ? cause
            : new ExpressSourceError('EXPRESS_IMPORT_FAILED', 'Could not load Express source', {
                cause,
              }),
      }),
    ),
} satisfies ContractImporter<ExpressSourceOptions, Promise<ImportResult<PortableHttpContract>>>;

const expressSourceSchema = Schema.Struct({
  kind: Schema.Literal('express'),
  root: Schema.String,
  entry: Schema.String,
  operation: Schema.Struct({ id: Schema.String, path: Schema.String }),
});
const decodeExpressSource = Schema.decodeUnknownSync(expressSourceSchema, {
  onExcessProperty: 'error',
});

export const expressSourceAdapter = defineSourceAdapter<ExpressSourceConfig, PortableHttpContract>({
  kind: 'express',
  version: '1',
  decode: decodeExpressSource,
  discover: (input, context) =>
    expressSourceImporter.load({
      root: resolve(context.cwd, input.root),
      entry: input.entry,
      operation: input.operation,
    }),
  fingerprint: (input, context) => expressFingerprint(input, context.cwd),
});
