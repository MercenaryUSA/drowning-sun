import http from 'node:http';
import { readFile } from 'node:fs/promises';
const files = { '/': ['index.html', 'text/html'], '/index.html': ['index.html', 'text/html'], '/game.js': ['game.js', 'text/javascript'], '/game.css': ['game.css', 'text/css'] };
const port = process.env.PORT || 5178;
http.createServer(async (q, r) => {
  const f = files[new URL(q.url, 'http://x').pathname];
  if (!f) { r.writeHead(404); return r.end(); }
  try { const b = await readFile(new URL('./dist/' + f[0], import.meta.url)); r.writeHead(200, { 'content-type': f[1] + '; charset=utf-8', 'cache-control': 'no-store' }); r.end(b); }
  catch { r.writeHead(500); r.end('Run npm run build first'); }
}).listen(port, '127.0.0.1', () => console.log('http://localhost:' + port));
