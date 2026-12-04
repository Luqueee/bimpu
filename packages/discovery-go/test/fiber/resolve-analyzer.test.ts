import { describe, expect, it } from 'vitest';
import { resolveFiberAnalyzer } from '../../src/fiber/resolve-analyzer';

describe('Fiber analyzer resolution', () => {
  it('uses an explicit absolute helper without requiring a platform package', () => {
    expect(resolveFiberAnalyzer(process.execPath)).toBe(process.execPath);
  });

  it('rejects a relative helper path', () => {
    expect(() => resolveFiberAnalyzer('custom-helper')).toThrow('absolute path');
  });

  it('explains a missing explicit helper', () => {
    expect(() => resolveFiberAnalyzer(`${process.execPath}/missing-helper`)).toThrow(
      'missing or not executable',
    );
  });
});
