import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { fiberSourceAdapter, fiberSourceImporter } from '@luqu/discovery-go';

const context = { cwd: process.cwd(), signal: new AbortController().signal };
const operations = [{ id: 'list', path: '/list' }];

it('rejects invalid and excess options before discovery or fingerprinting', () => {
  const source = { kind: 'fiber', root: '.', operations };
  expect(() => fiberSourceAdapter.discover({ ...source, extra: true }, context)).toThrow();
  expect(() =>
    fiberSourceAdapter.fingerprint({ ...source, operations: [{ id: 1, path: '/' }] }, context),
  ).toThrow();
});

it('discovers the same contract as the importer', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'luqu-fiber-analyzer-'));
  try {
    const analyzer = join(directory, 'analyzer');
    const helper = fileURLToPath(new URL('../../analyzer/', import.meta.url));
    const root = fileURLToPath(
      new URL('../../../../../tests/generation/fiber/shared-request/app/', import.meta.url),
    );
    execFileSync('go', ['build', '-mod=readonly', '-o', analyzer, './cmd/luqu-go-discovery'], {
      cwd: helper,
    });
    const selected = [{ id: 'strict', path: '/api/strict' }];
    const source = { kind: 'fiber', root, analyzer, operations: selected };
    expect(await fiberSourceAdapter.discover(source, context)).toEqual(
      await fiberSourceImporter.load({ root, analyzer, operations: selected }),
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}, 60_000);

it('tracks relevant inputs and rejects unsafe cache inputs', async () => {
  const parent = mkdtempSync(join(tmpdir(), 'luqu-fiber-'));
  const root = join(parent, 'root');
  try {
    mkdirSync(root);
    const source = { kind: 'fiber', root, analyzer: process.execPath, operations };
    writeFileSync(join(root, 'go.mod'), 'module example.com/test\n');
    writeFileSync(join(root, 'main.go'), 'package main\n');
    const first = await fiberSourceAdapter.fingerprint(source, context);
    expect(first).toBeDefined();
    expect(await fiberSourceAdapter.fingerprint(source, context)).toBe(first);
    writeFileSync(join(root, 'ignored.txt'), 'ignored');
    expect(await fiberSourceAdapter.fingerprint(source, context)).toBe(first);
    writeFileSync(join(root, 'main.go'), 'package other\n');
    expect(await fiberSourceAdapter.fingerprint(source, context)).not.toBe(first);
    writeFileSync(join(root, 'main.go'), '//go:embed data\n');
    expect(await fiberSourceAdapter.fingerprint(source, context)).toBeUndefined();
    writeFileSync(join(root, 'main.go'), 'package main\n');
    writeFileSync(join(root, 'go.mod'), 'module example.com/test\nreplace x => ../x\n');
    expect(await fiberSourceAdapter.fingerprint(source, context)).toBeUndefined();
    symlinkSync(root, join(parent, 'link'));
    expect(
      await fiberSourceAdapter.fingerprint({ ...source, root: join(parent, 'link') }, context),
    ).toBeUndefined();
    expect(
      await fiberSourceAdapter.fingerprint(
        { ...source, analyzer: join(parent, 'missing') },
        context,
      ),
    ).toBeUndefined();
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});
