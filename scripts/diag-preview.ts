/**
 * Preview diagnostic server (temporary).
 *
 * Logs EVERY byte the preview edge sends us, then answers 200. If the user
 * opens https://4173-<sandbox>.e2b.app and sees "DIAG OK", routing works and
 * the problem is Vite-specific. If they still see 502 and this log stays
 * empty, the edge never reaches the sandbox.
 */

import { createServer } from 'node:http';
import { appendFileSync } from 'node:fs';

const PORT = 4173;
const LOG = '/tmp/diag-4173.log';

const log = (line: string) => {
  const stamped = `[${new Date().toISOString()}] ${line}`;
  // eslint-disable-next-line no-console
  console.log(stamped);
  try {
    appendFileSync(LOG, stamped + '\n');
  } catch {}
};

const server = createServer((req, res) => {
  log(
    `REQ ${req.method} ${req.url} HTTP/${req.httpVersion} | ` +
      JSON.stringify(req.headers),
  );
  const body = `<!doctype html><html dir="rtl"><head><meta charset="utf-8"><title>DIAG OK</title></head>
<body style="background:#050505;color:#eee;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0">
<div style="text-align:center"><h1 style="color:#4ade80">DIAG OK</h1>
<p>مسیر پیش‌نمایش تا این پورت سالم است — ${new Date().toISOString()}</p>
<p style="color:#888;font-size:12px">port ${PORT} · sandbox ilofjfzuyzwnjbv2sofik</p></div></body></html>`;
  res.writeHead(200, {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(body);
});

server.on('connection', (socket) => {
  log(`CONN from ${socket.remoteAddress}:${socket.remotePort}`);
});

server.listen(PORT, '::', () => {
  log(`listening on :::${PORT} (dual-stack)`);
});
