import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { apiDrift } from './api-report';
import { freshApiReports } from './api-freshness';

const root = resolve(import.meta.dirname, '../../../..');
const [command, destination, ...extra] = process.argv.slice(2);
if (command === 'check' && !destination && extra.length === 0) {
  const errors = apiDrift(root, freshApiReports(root));
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  }
} else if (command === 'propose' && destination && extra.length === 0) {
  const reports = freshApiReports(root);
  const output = resolve(destination);
  mkdirSync(output);
  for (const report of reports) {
    const path = resolve(output, report.baseline);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, report.content, { flag: 'wx' });
  }
  console.log(`Candidate reports written to ${output}; review before updating baselines.`);
} else {
  throw new Error('Usage: api.ts check | api.ts propose <new-directory>');
}
