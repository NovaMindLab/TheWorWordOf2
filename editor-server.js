const http = require('http');
const fs = require('fs');
const path = require('path');
const root = __dirname;
const port = 8091;
const allowed = ['index.html', 'styles.css', 'game.js', 'data.js'];
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' };
const backupsDir = path.join(root, 'backups');
if (!fs.existsSync(backupsDir)) fs.mkdirSync(backupsDir);

function json(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 20 * 1024 * 1024) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(body || '{}')); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}
function safeBackupName(file) { return file.replace(/\W/g, '_') + '.'; }

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1:' + port);
  try {
    if (url.pathname === '/api/files') return json(res, 200, { files: allowed });
    if (url.pathname === '/api/read') {
      const f = url.searchParams.get('file');
      if (!allowed.includes(f)) return json(res, 403, { error: '不允许访问该文件' });
      return json(res, 200, { file: f, content: fs.readFileSync(path.join(root, f), 'utf8') });
    }
    if (url.pathname === '/api/save' && req.method === 'POST') {
      const body = await readBody(req);
      const f = body.file;
      if (!allowed.includes(f)) return json(res, 403, { error: '不允许修改该文件' });
      if (typeof body.content !== 'string') return json(res, 400, { error: '内容为空' });
      const target = path.join(root, f);
      const backup = path.join(backupsDir, safeBackupName(f) + Date.now() + '.bak');
      if (fs.existsSync(target)) fs.copyFileSync(target, backup);
      fs.writeFileSync(target, body.content, 'utf8');
      return json(res, 200, { ok: true, backup: path.basename(backup) });
    }
    if (url.pathname === '/api/backups') {
      const f = url.searchParams.get('file');
      if (!allowed.includes(f)) return json(res, 403, { error: '不允许访问' });
      const prefix = safeBackupName(f);
      const backups = fs.readdirSync(backupsDir).filter((n) => n.startsWith(prefix)).sort().reverse().map((n) => ({ name: n, time: fs.statSync(path.join(backupsDir, n)).mtimeMs }));
      return json(res, 200, { backups });
    }
    if (url.pathname === '/api/restore' && req.method === 'POST') {
      const body = await readBody(req);
      const f = body.file;
      if (!allowed.includes(f)) return json(res, 403, { error: '不允许访问' });
      const src = path.join(backupsDir, path.basename(body.backup || ''));
      if (!fs.existsSync(src)) return json(res, 404, { error: '备份不存在' });
      fs.copyFileSync(src, path.join(root, f));
      return json(res, 200, { ok: true });
    }
    if (url.pathname === '/api/close' && req.method === 'POST') {
      json(res, 200, { ok: true });
      setTimeout(() => process.exit(0), 200);
      return;
    }
    const file = path.join(root, url.pathname === '/' ? 'editor.html' : url.pathname.replace(/^\//, ''));
    if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end('Not found'); }
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(data);
    });
  } catch (e) {
    json(res, 500, { error: String(e.message || e) });
  }
}).listen(port, '127.0.0.1', () => console.log('War Smoke editor: http://127.0.0.1:' + port));
