import { Effect } from 'effect';
import { expectTypeOf } from 'vitest';
import type { PortableContract, PortableHttpContract } from '@bimpu/contracts';
import { compile } from '../../src/compilation';
import type { CompilationResult } from '../../src/compilation';
import type { ContractImporter } from '../../src/importers';
import type { ContractGenerator } from '../../src/generation';

interface OtherContract extends PortableContract<'other'> {
  readonly other: string;
}

declare const importer: ContractImporter<
  { readonly path: string },
  PortableHttpContract,
  'import-error'
>;
declare const generator: ContractGenerator<
  PortableHttpContract,
  { readonly target: string },
  'generation-error'
>;
declare const other: ContractGenerator<
  OtherContract,
  { readonly target: string },
  'generation-error'
>;

const result = compile({
  importer,
  generator,
  input: { path: 'input' },
  outputOptions: { target: 'output' },
});
Effect.map(result, (output) => output.contract.operations);
expectTypeOf(result).toEqualTypeOf<
  Effect.Effect<CompilationResult<PortableHttpContract>, 'import-error' | 'generation-error'>
>();
// @ts-expect-error - importer requires a path
compile({ importer, generator, input: {}, outputOptions: { target: 'output' } });
compile({
  importer,
  // @ts-expect-error - generator must accept the importer's HTTP contract
  generator: other,
  input: { path: 'input' },
  outputOptions: { target: 'output' },
});
