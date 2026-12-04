import { Schema } from 'effect';

const body = Schema.Struct({ required: Schema.Boolean, schema: Schema.String });
const param = Schema.Struct({ name: Schema.String, schema: Schema.String });
const header = Schema.Struct({
  name: Schema.String,
  required: Schema.Boolean,
  schema: Schema.String,
});
const response = Schema.Struct({
  status: Schema.Number,
  schema: Schema.optionalKey(Schema.String),
});
const operation = Schema.Struct({
  id: Schema.String,
  method: Schema.Literals(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
  path: Schema.String,
  params: Schema.optionalKey(Schema.Array(param)),
  query: Schema.optionalKey(Schema.Array(header)),
  headers: Schema.optionalKey(Schema.Array(header)),
  body: Schema.optionalKey(body),
  responses: Schema.Array(response),
});
const service = Schema.Struct({
  definitions: Schema.Record(Schema.String, Schema.Json),
  operations: Schema.Array(operation),
});
const manifest = Schema.Struct({
  version: Schema.Literal(1),
  project: Schema.String,
  services: Schema.Record(Schema.String, service),
});

export type HeaderSpec = typeof header.Type;
export type BodySpec = typeof body.Type;
export type ManifestOperation = typeof operation.Type;
export type ManifestService = typeof service.Type;
export const decodeManifest = Schema.decodeUnknownSync(manifest, { onExcessProperty: 'error' });
