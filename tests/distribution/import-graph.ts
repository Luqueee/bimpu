import { appendFileSync } from 'node:fs';
import type { ResolveHook } from 'node:module';

const graph = process.env.BIMPU_IMPORT_GRAPH;
if (!graph) throw new Error('BIMPU_IMPORT_GRAPH is required');

export const resolve: ResolveHook = async (specifier, context, nextResolve) => {
  const result = await nextResolve(specifier, context);
  if (specifier === 'bimpu' || context.parentURL?.includes('/node_modules/')) {
    appendFileSync(graph, `${result.url}\n`);
  }
  return result;
};
