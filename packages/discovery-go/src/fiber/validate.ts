import { isAbsolute } from 'node:path';
import type { FiberSourceOptions } from './model';
import type { FiberLocation, FiberReport } from './report';

function validatePaths(input: FiberSourceOptions): void {
  if (!isAbsolute(input.root) || (input.analyzer !== undefined && !isAbsolute(input.analyzer)))
    throw new Error('Root and analyzer must be absolute paths');
}

export function validateOptions(input: FiberSourceOptions): void {
  validatePaths(input);
  if (input.operations.length === 0) throw new Error('At least one operation is required');
  const ids = new Set<string>();
  for (const { id, path } of input.operations) {
    if (!/^[A-Za-z_$][\w$]*$/.test(id) || id === 'raw' || id === 'result' || ids.has(id))
      throw new Error(`Invalid or duplicate operation ID: ${id}`);
    if (!/^\/(?:[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\/?)?$/.test(path))
      throw new Error(`Expected a literal path: ${path}`);
    ids.add(id);
  }
}

function hasControlCharacter(path: string): boolean {
  for (let i = 0; i < path.length; i++) {
    const code = path.charCodeAt(i);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

function safePath(path: string): boolean {
  return (
    path.length > 0 &&
    !/[\\#]/.test(path) &&
    !hasControlCharacter(path) &&
    !isAbsolute(path) &&
    !/^[A-Za-z]:/.test(path) &&
    path.split('/').every((part) => part !== '' && part !== '.' && part !== '..')
  );
}

function validateLocation(at: FiberLocation, sources: ReadonlySet<string>): void {
  if (!sources.has(at.file) || !Number.isSafeInteger(at.offset) || at.offset < 0)
    throw new Error(`Invalid source location: ${at.file}:${at.offset}`);
}

// validateHeaders comprueba nombres y evidencia de cabeceras informadas.
function validateHeaders(
  operation: FiberReport['operations'][number],
  sources: ReadonlySet<string>,
): void {
  const headers = new Set<string>();
  for (const header of operation.headers ?? []) {
    validateLocation(header.at, sources);
    if (
      !/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(header.name) ||
      headers.has(header.name.toLowerCase())
    )
      throw new Error(`Invalid or duplicate header: ${header.name}`);
    headers.add(header.name.toLowerCase());
  }
}

function validateOperation(
  operation: FiberReport['operations'][number],
  sources: ReadonlySet<string>,
): void {
  validateLocation(operation.route, sources);
  validateLocation(operation.body.at, sources);
  validateHeaders(operation, sources);
  const statuses = new Set<number>();
  for (const response of operation.responses) {
    validateLocation(response.at, sources);
    if (
      !Number.isInteger(response.status) ||
      response.status < 100 ||
      response.status > 599 ||
      statuses.has(response.status)
    )
      throw new Error(`Invalid response status for ${operation.id}: ${response.status}`);
    statuses.add(response.status);
  }
  if (!operation.responses.some(({ status }) => status >= 200 && status < 300))
    throw new Error(`Missing success response: ${operation.id}`);
}

export function validateReport(report: FiberReport, input: FiberSourceOptions): void {
  const sources = new Set<string>();
  for (const source of report.sources) {
    if (!safePath(source.path) || !/^[a-f0-9]{64}$/.test(source.sha256) || sources.has(source.path))
      throw new Error(`Invalid or duplicate source: ${source.path}`);
    sources.add(source.path);
  }
  const selected = new Map(input.operations.map(({ id, path }) => [id, path]));
  const seen = new Set<string>();
  for (const operation of report.operations) {
    if (seen.has(operation.id) || selected.get(operation.id) !== operation.path)
      throw new Error(`Unexpected or duplicate operation: ${operation.id}`);
    seen.add(operation.id);
    validateOperation(operation, sources);
  }
  if (seen.size !== selected.size)
    throw new Error('Analyzer did not return every selected operation');
}
