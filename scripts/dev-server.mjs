// Local development server: serves public/ statically and routes the
// API/public data paths through lib/handler.js, mirroring Vercel.
// Usage: BOUNTY_DATA_DIR=../data-repo/data node scripts/dev-server.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleRequest, normalizeRoute } from '../lib/handler.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const port = Number(process.env.PORT || 4173);

const TYPES = {
  '.png':'image/png', '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

const isApiRoute = (route) =>
  ['/sitemap.xml','/privacy','/terms'].includes(route) || route.startsWith('/api/') ||
  route === '/api-docs' ||
  route === '/llms.txt' ||
  route === '/changes' ||
  route === '/changes.xml' ||
  route === '/program' ||
  route.startsWith('/program/');

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  const route = normalizeRoute(url.pathname);
  if (isApiRoute(route)) return handleRequest(req, res);

  const rel = url.pathname === '/' || /^\/(workspace|dashboard|reports|account)(\/|$)/.test(url.pathname) ? 'index.html' : url.pathname.slice(1);
  const file = path.normalize(path.join(root, rel));
  if (!file.startsWith(root)) {
    res.statusCode = 403;
    return res.end('forbidden');
  }
  try {
    const body = await readFile(file);
    res.statusCode = 200;
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.end(body);
  } catch {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('not found');
  }
});

server.listen(port, () => {
  console.log(`Timtamz Bounty Tracker dev server: http://localhost:${port}/`);
  console.log(
    process.env.BOUNTY_DATA_DIR
      ? `Data: local folder ${process.env.BOUNTY_DATA_DIR}`
      : process.env.GITHUB_DATA_TOKEN
        ? 'Data: GitHub private data repository'
        : 'Data: empty fallback (set BOUNTY_DATA_DIR or GITHUB_DATA_TOKEN)',
  );
});
