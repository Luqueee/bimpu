import type {
  checkProjects,
  generateProjects,
  testProjects,
  CheckedProject,
  CommandOptions,
  GeneratedProject,
} from 'luqu/cli';

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;

export type CliExports = [typeof testProjects, GeneratedProject, CheckedProject];
export const generateOptions: Same<
  Parameters<typeof generateProjects>[0],
  CommandOptions | undefined
> = true;
export const checkOptions: Same<Parameters<typeof checkProjects>[0], CommandOptions | undefined> =
  true;
