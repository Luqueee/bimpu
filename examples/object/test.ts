import { testFor } from 'luqu/vitest';
import project from './luqu.config';

// Bind Vitest to the project once; every test file imports this `test`.
export const test = testFor(project);
