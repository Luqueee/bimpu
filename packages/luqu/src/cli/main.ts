import { checkProjects, generateProjects, introspectProject, testProjects } from './commands';

const usage =
  'Usage: luqu <generate [--check]|test [--runner=vitest|node:test]|introspect <name> [--check]> [project]';
const runners = ['vitest', 'node:test'] as const;
const runnerFlag = '--runner=';
/** What each command accepts: the `--check` flag, the `--runner` flag and how many names. */
const accepts = {
  generate: { check: true, runner: false, names: [0, 1] },
  test: { check: false, runner: true, names: [0, 1] },
  introspect: { check: true, runner: false, names: [1, 1] },
} as const;

function runnerOf(rest: readonly string[]) {
  const flag = rest.find((argument) => argument.startsWith(runnerFlag))?.slice(runnerFlag.length);
  const runner = runners.find((candidate) => candidate === flag);
  if (flag !== undefined && !runner) throw new Error(usage);
  return runner;
}

function parse(args: readonly string[]) {
  const [command, ...rest] = args;
  if (command !== 'generate' && command !== 'test' && command !== 'introspect')
    throw new Error(usage);
  const rule = accepts[command];
  const runner = runnerOf(rest);
  const names = rest.filter((arg) => arg !== '--check' && !arg.startsWith(runnerFlag));
  const checks = rest.filter((arg) => arg === '--check').length;
  const [min, max] = rule.names;
  if (
    checks > (rule.check ? 1 : 0) ||
    (runner && !rule.runner) ||
    names.length < min ||
    names.length > max
  )
    throw new Error(usage);
  return { command, check: checks > 0, project: names[0], runner };
}

async function generate(options: Parameters<typeof generateProjects>[0], check: boolean) {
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

export async function main(args: readonly string[], signal: AbortSignal): Promise<void> {
  const { command, check, project, runner } = parse(args);
  if (command === 'introspect') return introspectProject({ signal, name: project ?? '', check });
  const options = {
    signal,
    ...(project === undefined ? {} : { project }),
    ...(runner === undefined ? {} : { runner }),
  };
  if (command === 'test') return testProjects(options);
  return generate(options, check);
}
