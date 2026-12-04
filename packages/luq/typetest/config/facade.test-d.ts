import { expectTypeOf } from 'vitest';
import { defineHttpContract, defineProject, defineTestConfig } from 'luq';
import type { LuqConfig, ProjectDefinition } from 'luq';

const api = { baseUrl: 'http://localhost:8080' } as const;
const project = defineProject({ api });

expectTypeOf(project).toEqualTypeOf<ProjectDefinition<{ readonly api: typeof api }>>();
expectTypeOf(project.services.api.baseUrl).toEqualTypeOf<'http://localhost:8080'>();
expectTypeOf(defineHttpContract({})).toEqualTypeOf<{}>();
expectTypeOf(defineTestConfig).parameter(0).toEqualTypeOf<LuqConfig>();
