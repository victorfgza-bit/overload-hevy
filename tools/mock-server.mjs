// Local stand-in for the Worker: serves src/ and fakes /api/* with the demo data, so the live path can be tested
// without Hevy or Claude. node tools/mock-server.mjs 8787
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../src');
const W = JSON.parse(fs.readFileSync(root + '/demo-workouts.json')); const R = JSON.parse(fs.readFileSync(root + '/demo-routines.json'));
const C = JSON.parse(fs.readFileSync(root + '/demo-coach.json'));
const puts = [];
const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/api/config') return send(res, 200, { client_id: 'mock-client', coach: true });
  if (u.pathname === '/api/token') return send(res, 200, { access_token: 'mock-token' });
  if (u.pathname === '/api/coach') return send(res, 200, { ...C.en, model: 'mock' });
  if (u.pathname === '/api/_puts') return send(res, 200, puts);
  if (u.pathname.startsWith('/api/hevy/')) {
    if (req.headers.authorization !== 'Bearer mock-token') return send(res, 401, { error: 'no token' });
    const p = u.pathname.slice(9), page = +u.searchParams.get('page') || 1, size = +u.searchParams.get('pageSize') || 10;
    if (p === '/v1/workouts') return send(res, 200, { page, page_count: Math.ceil(W.length / size), workouts: W.slice((page - 1) * size, page * size) });
    if (p === '/v1/routines') return send(res, 200, { page, page_count: 1, routines: R });
    if (req.method === 'PUT' && p.startsWith('/v1/routines/')) { let b = ''; for await (const c of req) b += c; puts.push({ path: p, body: JSON.parse(b) }); return send(res, 200, { ok: true }); }
    return send(res, 404, { error: 'not mocked' });
  }
  const f = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname);
  if (!f.startsWith(root) || !fs.existsSync(f)) return send(res, 404, 'not found', 'text/plain');
  send(res, 200, fs.readFileSync(f), { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' }[path.extname(f)] || 'text/plain');
}).listen(+process.argv[2] || 8787);
