/**
 * Spark Duel server — HTTP bootstrap.
 *
 * Zero runtime dependencies: node:http only. Bind 0.0.0.0 so the Arena
 * preview proxy can reach it; never expose a money route without the audit
 * gates from docs/audit-protocol.md.
 */

import { createServer } from 'node:http';
import { handleRequest } from './router.js';

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';

const server = createServer((req, res) => {
  const result = handleRequest(req.method || 'GET', req.url || '/');

  const headers: Record<string, string> = {
    'content-type': 'application/json; charset=utf-8',
    // Dev-friendly CORS: the Vite proxy makes this same-origin in practice;
    // the explicit header keeps direct preview hits working.
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
  };

  if (result.status === 204) {
    res.writeHead(204, headers);
    res.end();
    return;
  }

  res.writeHead(result.status, headers);
  res.end(JSON.stringify(result.body));
});

server.listen(PORT, HOST, () => {
  // eslint-disable-next-line no-console
  console.log(`[spark-duel-server] listening on http://${HOST}:${PORT}`);
});
