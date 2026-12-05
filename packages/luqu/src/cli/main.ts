import { checkProjects, generateProjects, testProjects } from './commands';

const usage = 'Usage: luqu <generate [--check]|test> [project]';

function parse(args: readonly string[]) {
  const [command, ...rest] = args;
  const names = rest.filter((argument) => argument !== '--check');
  const check = rest.length > names.length;
  if (
    (command !== 'generate' && command !== 'test') ||
    names.length > 1 ||
    rest.length - names.length > 1 ||
    (check && command !== 'generate')
  )
    throw new Error(usage);
  return { command, check, project: names[0] };
}

export async function main(args: readonly string[], signal: AbortSignal): Promise<void> {
  const { command, check, project } = parse(args);
  const options = { signal, ...(project === undefined ? {} : { project }) };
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
