import type {
  ginSourceAdapter,
  ginSourceImporter,
  GinSourceConfig,
  GinSourceError,
  GinSourceOptions,
} from '@luqu/discovery-go';
import type { LuquSources } from 'luqu';

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;

export type GinExports = [typeof ginSourceAdapter, GinSourceConfig, GinSourceError];
export const ginOptions: Same<Parameters<typeof ginSourceImporter.load>[0], GinSourceOptions> =
  true;
export const ginSource: Same<LuquSources['gin'], GinSourceConfig> = true;
