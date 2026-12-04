#!/usr/bin/env node
import { main } from './main';

const controller = new AbortController();
function interrupt(): void {
  controller.abort(new Error('Bimpu interrupted'));
}
process.once('SIGINT', interrupt);
process.once('SIGTERM', interrupt);
try {
  await main(process.argv.slice(2), controller.signal);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = controller.signal.aborted ? 130 : 1;
} finally {
  process.off('SIGINT', interrupt);
  process.off('SIGTERM', interrupt);
}
