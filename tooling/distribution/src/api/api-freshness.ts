import { execFileSync } from 'node:child_process';
import { apiReports } from './api-report';
import type { ApiReport } from './api-report';

export function freshApiReports(
  root: string,
  build: () => void = () => {
    execFileSync('bun', ['tooling/distribution/src/build/build.ts'], {
      cwd: root,
      stdio: 'inherit',
    });
  },
): ApiReport[] {
  build();
  return apiReports(root);
}
