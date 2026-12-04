import { Effect } from 'effect';
import type { PortableHttpContract } from '@bimpu/contracts';
import { generateClient } from '@bimpu/codegen';

import { HttpGenerationError } from './errors';

export const httpGenerator = {
  id: 'bimpu.http-client',
  version: '1',
  generate: (contract: PortableHttpContract) =>
    Effect.tryPromise({
      try: () => generateClient(contract),
      catch: (cause) => new HttpGenerationError(cause),
    }),
};
