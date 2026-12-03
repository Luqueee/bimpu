import { expectTypeOf } from 'vitest';
import { defineHttpContract, defineProject } from 'bimpu';
import type { ProjectDefinition } from 'bimpu';

const api = { baseUrl: 'http://localhost:8080' } as const;
const project = defineProject({ api });

expectTypeOf(project).toEqualTypeOf<ProjectDefinition<{ readonly api: typeof api }>>();
expectTypeOf(project.services.api.baseUrl).toEqualTypeOf<'http://localhost:8080'>();
expectTypeOf(defineHttpContract({})).toEqualTypeOf<{}>();
