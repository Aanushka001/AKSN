// Serves the built app (dist/) when the frontend runs as a Node web service,
// e.g. a Render "Web Service" whose start command is `npm start`.
// A Render "Static Site" does not need this file.
//
//   npm run build && node server.js     (PORT defaults to 4173)
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = join(fileURLToPath(new URL('.', import.meta.url)), 'dist');
const PORT = Number(process.env.PORT) || 4173;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

async function fileFor(urlPath) {
  // Stay inside dist/, whatever the URL says.
  const relative = normalize(decodeURIComponent(urlPath)).replace(/^([/\\]|\.\.([/\\]|$))+/, '');
  const full = join(DIST, relative);
  if (!full.startsWith(DIST + sep) && full !== DIST) return null;
  try {
    const info = await stat(full);
    return info.isFile() ? full : null;
  } catch {
    return null;
  }
}

const server = createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  const path = new URL(req.url, 'http://localhost').pathname;
  let file;
  try {
    file = await fileFor(path);
  } catch {
    res.writeHead(400).end();
    return;
  }
  // Single-page app: any page URL (/bookings, /profile) gets index.html.
  const isAsset = path.startsWith('/assets/');
  if (!file && isAsset) {
    res.writeHead(404).end('Not found');
    return;
  }
  file ??= join(DIST, 'index.html');

  res.writeHead(200, {
    'Content-Type': TYPES[extname(file)] || 'application/octet-stream',
    // Built assets have a content hash in their name, so they never change.
    'Cache-Control': isAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  });
  if (req.method === 'HEAD') return res.end();
  createReadStream(file).pipe(res);
});

stat(join(DIST, 'index.html'))
  .then(() => {
    server.listen(PORT, () => console.log(`AKSN frontend on http://localhost:${PORT}`));
  })
  .catch(() => {
    console.error('\ndist/index.html not found. Run `npm run build` first.\n');
    process.exit(1);
  });

process.on('SIGTERM', () => server.close(() => process.exit(0)));
