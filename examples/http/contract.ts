import type { StandardSchemaV1 } from '@standard-schema/spec';
import { http } from '@luqu/http';

interface User {
  readonly id: string;
  readonly name: string;
}
interface Failure {
  readonly message: string;
}

// Any Standard Schema library works (Zod, Valibot, ArkType...). These are written by hand so the
// example has no dependency.
function schema<T>(
  check: (value: Record<string, unknown>) => T | undefined,
): StandardSchemaV1<unknown, T> {
  return {
    '~standard': {
      version: 1,
      vendor: 'example',
      validate(value) {
        const found = typeof value === 'object' && value !== null ? check({ ...value }) : undefined;
        return found === undefined
          ? { issues: [{ message: 'Unexpected shape' }] }
          : { value: found };
      },
    },
  };
}

const text = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

const user = schema<User>((v) => {
  const id = text(v.id);
  const name = text(v.name);
  return id === undefined || name === undefined ? undefined : { id, name };
});
const failure = schema<Failure>((v) => {
  const message = text(v.message);
  return message === undefined ? undefined : { message };
});
const params = schema<{ readonly id: string }>((v) => {
  const id = text(v.id);
  return id === undefined ? undefined : { id };
});

export const contract = http.define({
  getUser: {
    method: 'GET',
    path: '/users/:id',
    params,
    response: user,
    responses: { 200: user, 404: failure },
  },
});
