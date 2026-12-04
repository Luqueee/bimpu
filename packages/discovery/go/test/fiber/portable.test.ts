import { expect, it } from 'vitest';
import { portableContract } from '../../src/fiber/portable';
import { decodeReport } from '../../src/fiber/report';
import { validateReport } from '../../src/fiber/validate';

it('preserves a route header and its module-relative evidence', () => {
  const route = 'internal/routes/router.go';
  const middleware = 'internal/middleware/auth.go';
  const report = decodeReport({
    version: 1,
    sources: [route, middleware].map((path) => ({ path, sha256: 'a'.repeat(64) })),
    operations: [
      {
        id: 'run',
        path: '/run',
        route: { file: route, offset: 10 },
        body: { at: { file: route, offset: 20 }, schema: { type: 'object' } },
        headers: [{ name: 'Authorization', required: false, at: { file: middleware, offset: 30 } }],
        responses: [{ status: 200, at: { file: route, offset: 40 }, schema: { type: 'object' } }],
      },
    ],
  });
  validateReport(report, { root: '/module/cmd/server', operations: [{ id: 'run', path: '/run' }] });
  const contract = portableContract(report);
  const parameter = contract.operations[0]?.parameters[0];
  expect(parameter).toMatchObject({ name: 'Authorization', in: 'header', required: false });
  expect(contract.operations[0]?.source).toBe(`root0/${route}`);
  expect(contract.schemas.find((schema) => schema.id === parameter?.schema)).toMatchObject({
    source: `root0/${middleware}`,
    pointer: '/fiber/30/header/run/Authorization',
    schema: { type: 'string' },
  });
});
