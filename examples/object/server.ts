// A service in any language would do: Luqu only needs the line it prints once it listens.
import { createServer } from 'node:http';

const server = createServer((req, res) => {
  res.end(req.url === '/health' ? 'ok' : (process.env.DATABASE_URL ?? ''));
});

server.listen(0, '127.0.0.1', () => {
  const address = server.address();
  if (address !== null && typeof address === 'object')
    console.log(`LUQU_READY http://127.0.0.1:${address.port}`);
});
