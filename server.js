#!/usr/bin/env node
// Tiny zero-dependency server for running Hearth on your own computer.
//   node server.js            -> http://localhost:8080 (only this computer)
//   node server.js --lan      -> also reachable by phones/laptops on your Wi-Fi
//   PORT=3000 node server.js  -> pick another port
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { exec } = require('child_process');
const ROOT = __dirname;
const PORT = +process.env.PORT || 8080;
const LAN = process.argv.includes('--lan');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.md': 'text/markdown', '.ico': 'image/x-icon' };

http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT) || /[\\/](\.|node_modules)/.test(path.relative(ROOT, file))) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  });
}).listen(PORT, LAN ? '0.0.0.0' : '127.0.0.1', () => {
  const url = `http://localhost:${PORT}`;
  console.log(`\n  Hearth is running at ${url}`);
  if (LAN) for (const a of Object.values(os.networkInterfaces()).flat()) if (a && a.family === 'IPv4' && !a.internal) console.log(`  On your Wi-Fi:       http://${a.address}:${PORT}`);
  console.log('  Press Ctrl+C to stop.\n');
  if (!process.argv.includes('--no-open')) exec(process.platform === 'win32' ? `start ${url}` : process.platform === 'darwin' ? `open ${url}` : `xdg-open ${url}`, () => {});
});
