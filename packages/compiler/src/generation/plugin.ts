import { Effect } from 'effect';
import type { PortableHttpContract } from '@luq/contracts';
import { generateClient } from '@luq/codegen';

import { HttpGenerationError } from './errors';

export const httpGenerator = {
  id: 'luq.http-client',
  version: '1',
  generate: (contract: PortableHttpContract) =>
    Effect.tryPromise({
      try: () => generateClient(contract),
      catch: (cause) => new HttpGenerationError(cause),
    }),
};
