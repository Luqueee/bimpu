import { checkProjects, generateProjects, testProjects } from './commands';

const usage = 'Usage: luqu <generate [--check]|test [--runner=vitest|node:test]> [project]';
const runners = ['vitest', 'node:test'] as const;

const runnerFlag = '--runner=';

function runnerOf(rest: readonly string[]) {
  const flag = rest.find((argument) => argument.startsWith(runnerFlag))?.slice(runnerFlag.length);
  const runner = runners.find((candidate) => candidate === flag);
  if (flag !== undefined && !runner) throw new Error(usage);
  return runner;
}

function parse(args: readonly string[]) {
  const [command, ...rest] = args;
  const runner = runnerOf(rest);
  const names = rest.filter((arg) => arg !== '--check' && !arg.startsWith(runnerFlag));
  const checks = rest.filter((arg) => arg === '--check').length;
  const check = checks > 0;
  if (
    (command !== 'generate' && command !== 'test') ||
    names.length > 1 ||
    checks > 1 ||
    (check && command !== 'generate') ||
    (runner && command !== 'test')
  )
    throw new Error(usage);
  return { command, check, project: names[0], runner };
}

export async function main(args: readonly string[], signal: AbortSignal): Promise<void> {
  const { command, check, project, runner } = parse(args);
  const options = {
    signal,
    ...(project === undefined ? {} : { project }),
    ...(runner === undefined ? {} : { runner }),
  };
  if (command === 'test') return testProjects(options);
  if (!check) {
    const generated = await generateProjects(options);
    if (generated.length === 0) console.log('Nothing to generate: this config has no projects');
    for (const { project: name } of generated)
      console.log(`Generated .luqu/${name}/clients.json and clients.d.ts`);
    return;
  }
  const checked = await checkProjects(options);
  const stale = checked.flatMap(({ stale: files }) => files);
  if (stale.length)
    throw new Error(`Generated files are out of date: ${stale.join(', ')}. Run luqu generate.`);
  for (const { project: name } of checked) console.log(`Up to date: ${name}`);
}
