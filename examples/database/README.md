# database

Types for a real database. `luqu introspect db` starts the Postgres of `luqu.config.ts`, runs the migration command declared for it, reads the catalog and writes `.luqu/db/schema.ts`: a typed `const` with the tables, columns and primary keys.

```
bun run example:database
```

A test then types its rows with what was generated:

```ts
import type { Row } from 'luqu';
import { schema } from './.luqu/db/schema';

type User = Row<typeof schema.users>; // { id: number; name: string; bio: string | null; created_at: Date }
```

`luqu introspect db --check` compares without writing and fails when the file is stale: run it in CI. Commit the generated file, and keep formatters away from `.luqu/`. Needs Docker and the `pg` package in the project.
