import path from 'node:path';
import type ts from 'typescript';

export function isDocumentedTypeExpectation(
  source: ts.SourceFile,
  root: string,
  comment: string,
): boolean {
  const file = path.relative(root, source.fileName).split(path.sep).join('/');
  return (
    (/^(?:packages\/.+|tooling\/[^/]+)\/typetest\/.+\.test-d\.[cm]?tsx?$/.test(file) ||
      /^tests\/distribution\/.+\.[cm]?tsx?$/.test(file)) &&
    /^\/\/\s*@ts-expect-error\s+(?:--?\s*)?[^\s-][^\r\n]*$/.test(comment) &&
    !/(?:eslint|oxlint|tslint)-disable|@ts-(?:ignore|nocheck)/.test(comment)
  );
}
