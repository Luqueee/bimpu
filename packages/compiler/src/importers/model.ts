import type { Effect } from 'effect';
import type { PortableContract } from '@bimpu/contracts';

export interface ImportDiagnostic {
  readonly code: string;
  readonly message: string;
  readonly source?: string;
  readonly pointer?: string;
}

export interface ImportResult<TContract extends PortableContract> {
  readonly contract: TContract;
  readonly diagnostics: readonly ImportDiagnostic[];
}

export interface ContractImporter<
  TOptions,
  TContract extends PortableContract,
  TError,
  TRequirements = never,
> {
  readonly id: string;
  readonly version: string;
  readonly sourceFormat: string;
  readonly requiredCapabilities: readonly string[];
  readonly load: (
    options: TOptions,
  ) => Effect.Effect<ImportResult<TContract>, TError, TRequirements>;
}
