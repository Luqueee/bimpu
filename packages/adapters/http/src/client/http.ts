import { defineHttpContract } from '@luq/contracts';
import { createHttpClient } from './client';

export const http = {
  client: createHttpClient,
  define: defineHttpContract,
} as const;
