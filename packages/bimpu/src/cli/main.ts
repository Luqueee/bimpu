import { realpath } from 'node:fs/promises';
import { projects } from './load';
import { prepare } from './prepare';
import { runProject } from './run';

export async function main(args: readonly string[], signal: AbortSignal): Promise<void> {
  const [command, selected] = args;
  if (args.length > 2 || (command !== 'generate' && command !== 'test'))
    throw new Error('Usage: bimpu <generate|test> [project]');
  const cwd = await realpath(process.cwd());
  for (const [name, project] of await projects(cwd, selected)) {
    signal.throwIfAborted();
    if (command === 'generate') {
      await prepare(cwd, name, project);
      console.log(`Generated .bimpu/${name}/clients.json and clients.d.ts`);
    } else await runProject({ cwd, name, project, signal });
  }
}
