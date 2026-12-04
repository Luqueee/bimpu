import { expect, it } from 'vitest';
import { defineProject } from 'luq';

it('groups services without changing their runtime identities', () => {
  const api = { baseUrl: 'http://localhost:8080' } as const;
  const project = defineProject({ api });

  expect(project).toEqual({ services: { api } });
  expect(project.services.api).toBe(api);
});
