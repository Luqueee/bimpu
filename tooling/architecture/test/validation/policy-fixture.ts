import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export function repositoryProfiles(): unknown {
  const policy: unknown = JSON.parse(readFileSync(resolve('tooling/policies/policy.json'), 'utf8'));
  if (typeof policy !== 'object' || policy === null || !('profiles' in policy))
    throw new Error('Missing repository profiles');
  return policy.profiles;
}
