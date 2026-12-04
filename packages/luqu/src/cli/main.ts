import { realpath } from 'node:fs/promises';
import { projects } from './load';
import { prepare } from './prepare';
import { runProject } from './run';

export async function main(args: readonly string[], signal: AbortSignal): Promise<void> {
  const [command, selected] = args;
  if (args.length > 2 || (command !== 'generate' && command !== 'test'))
    throw new Error('Usage: luqu <generate|test> [project]');
  const cwd = await realpath(process.cwd());
  const { entries, registry } = await projects(cwd, selected);
  for (const [name, project] of entries) {
    signal.throwIfAborted();
    if (command === 'generate') {
      await prepare({ cwd, name, project, registry, signal });
      console.log(`Generated .luqu/${name}/clients.json and clients.d.ts`);
    } else await runProject({ cwd, name, project, registry, signal });
  }
}
