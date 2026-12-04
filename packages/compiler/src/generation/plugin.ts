import { Effect } from 'effect';
import type { PortableHttpContract } from '@luqu/contracts';
import { generateClient } from '@luqu/codegen';

import { HttpGenerationError } from './errors';

export const httpGenerator = {
  id: 'luqu.http-client',
  version: '1',
  generate: (contract: PortableHttpContract) =>
    Effect.tryPromise({
      try: () => generateClient(contract),
      catch: (cause) => new HttpGenerationError(cause),
    }),
};
