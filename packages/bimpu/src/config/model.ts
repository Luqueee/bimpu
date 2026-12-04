import type { ServiceProcess } from '@bimpu/runtime';

interface OperationSelection {
  readonly id: string;
  readonly path: string;
}

export type ServiceSource =
  | {
      readonly kind: 'express';
      readonly root: string;
      readonly entry: string;
      readonly operation: OperationSelection;
    }
  | {
      readonly kind: 'fiber';
      readonly root: string;
      readonly analyzer?: string;
      readonly operations: readonly OperationSelection[];
    };

export interface ConfiguredProject {
  readonly include: readonly string[];
  readonly services: Readonly<
    Record<string, { readonly source: ServiceSource; readonly process: ServiceProcess }>
  >;
}

export interface BimpuConfig {
  readonly projects: Readonly<Record<string, ConfiguredProject>>;
}
