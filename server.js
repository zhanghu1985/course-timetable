'use strict';

/**
 * 课程表同步服务
 *  - 静态托管 index.html / styles.css / app.js 等
 *  - /api/rooms 同步房间接口（GET / POST / PUT），数据落盘到 data/rooms.json
 *  - 零依赖：只用 Node 内置模块
 *  - 本机运行：node server.js   （默认 http://localhost:8787，手机连同一 Wi-Fi 访问打印出的局域网地址）
 *  - 线上运行：由发布环境注入 PORT，监听 0.0.0.0
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const ROOT = __dirname;
const DATA_DIR = process.env.SYNC_DATA_DIR || path.join(ROOT, 'data');
const DATA_FILE = path.join(DATA_DIR, 'rooms.json');
const PORT = Number(process.env.PORT) || 8787;
const HOST = process.env.HOST || '0.0.0.0';
const MAX_BODY = 512 * 1024; // 512KB
const ROOM_TTL_MS = 90 * 24 * 3600 * 1000; // 90 天未更新自动清理

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};
const STATIC_FILES = new Set([
  'index.html', 'styles.css', 'app.js', 'manifest.webmanifest', 'icon.svg', 'favicon.ico'
]);

let rooms = loadRooms();
let persistTimer = null;

function loadRooms() {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const obj = JSON.parse(raw);
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
  } catch (e) { /* 文件不存在或损坏：从空开始 */ }
  return {};
}

function schedulePersist() {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = DATA_FILE + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(rooms));
      fs.renameSync(tmp, DATA_FILE);
    } catch (e) {
      // 例如发布环境只读文件系统：退化为内存存储，服务仍可用
      console.error('[sync] persist failed (room kept in memory):', e.message);
    }
  }, 150);
  if (persistTimer.unref) persistTimer.unref();
}

function pruneRooms() {
  const cutoff = Date.now() - ROOM_TTL_MS;
  let changed = false;
  Object.keys(rooms).forEach(k => {
    if (!rooms[k] || typeof rooms[k].updatedAt !== 'number' || rooms[k].updatedAt < cutoff) {
      delete rooms[k];
      changed = true;
    }
  });
  if (changed) schedulePersist();
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 去掉易混淆的 I O 0 1
function newCode() {
  for (let attempt = 0; attempt < 30; attempt++) {
    let s = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) s += ALPHABET[bytes[i] % ALPHABET.length];
    if (!rooms[s]) return s;
  }
  return null;
}

function sanitizeData(d) {
  if (!d || typeof d !== 'object') return null;
  const out = { courses: [], settings: {} };
  if (Array.isArray(d.courses)) {
    out.courses = d.courses.slice(0, 300).filter(c => c && typeof c === 'object' && c.name).map(c => ({
      id: String(c.id || '').slice(0, 40),
      name: String(c.name).slice(0, 40),
      room: String(c.room || '').slice(0, 40),
      teacher: String(c.teacher || '').slice(0, 30),
      day: Math.min(6, Math.max(0, Number(c.day) || 0)),
      start: Math.min(14, Math.max(1, Number(c.start) || 1)),
      span: Math.min(8, Math.max(1, Number(c.span) || 1)),
      weeks: String(c.weeks || '1-16').slice(0, 60),
      color: String(c.color || 'blue').slice(0, 12)
    }));
  }
  const st = d.settings && typeof d.settings === 'object' ? d.settings : {};
  out.settings = {
    weeks: Math.min(30, Math.max(1, Number(st.weeks) || 20)),
    periods: Math.min(14, Math.max(8, Number(st.periods) || 12)),
    theme: ['auto', 'light', 'dark'].includes(st.theme) ? st.theme : 'auto'
  };
  return out;
}

function sendJson(res, status, obj) {
  const text = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store'
  });
  res.end(text);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('too_large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        const obj = text ? JSON.parse(text) : {};
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('bad');
        resolve(obj);
      } catch (e) {
        reject(Object.assign(new Error('bad_json'), { status: 400 }));
      }
    });
    req.on('error', () => reject(Object.assign(new Error('network'), { status: 400 })));
  });
}

function notFound(res) {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    let pathname;
    try { pathname = decodeURIComponent(url.pathname); } catch (e) { pathname = url.pathname; }

    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, rooms: Object.keys(rooms).length });
    }

    if (pathname === '/api/rooms' && req.method === 'POST') {
      const body = await readJson(req);
      const data = sanitizeData(body.data);
      if (!data) return sendJson(res, 400, { error: 'bad_data' });
      pruneRooms();
      const code = newCode();
      if (!code) return sendJson(res, 503, { error: 'no_code' });
      const now = Date.now();
      rooms[code] = { code: code, updatedAt: now, writer: String(body.writer || '').slice(0, 40), data: data };
      schedulePersist();
      return sendJson(res, 201, { code: code, updatedAt: now });
    }

    const m = pathname.match(/^\/api\/rooms\/([A-Z0-9]{4,12})$/);
    if (m) {
      const code = m[1];
      if (req.method === 'GET') {
        const room = rooms[code];
        if (!room) return sendJson(res, 404, { error: 'not_found' });
        return sendJson(res, 200, room);
      }
      if (req.method === 'PUT' || req.method === 'POST') {
        const body = await readJson(req);
        const data = sanitizeData(body.data);
        if (!data) return sendJson(res, 400, { error: 'bad_data' });
        const now = Date.now();
        rooms[code] = { code: code, updatedAt: now, writer: String(body.writer || '').slice(0, 40), data: data };
        schedulePersist();
        return sendJson(res, 200, { code: code, updatedAt: now });
      }
      return sendJson(res, 405, { error: 'method' });
    }

    if (pathname.startsWith('/api/')) return sendJson(res, 404, { error: 'not_found' });

    if (req.method === 'GET' || req.method === 'HEAD') {
      const file = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      if (!STATIC_FILES.has(file)) return notFound(res);
      fs.readFile(path.join(ROOT, file), (err, buf) => {
        if (err) return notFound(res);
        res.writeHead(200, {
          'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
          'Content-Length': buf.length,
          'Cache-Control': 'no-cache'
        });
        if (req.method === 'HEAD') return res.end();
        res.end(buf);
      });
      return;
    }

    notFound(res);
  } catch (e) {
    const status = e && e.status ? e.status : 500;
    if (res.headersSent) { try { res.end(); } catch (err) { /* ignore */ } return; }
    sendJson(res, status, { error: status === 500 ? 'server_error' : (e.message || 'error') });
  }
});

server.listen(PORT, HOST, () => {
  const addrs = [];
  try {
    Object.values(os.networkInterfaces()).forEach(list => (list || []).forEach(i => {
      if (i.family === 'IPv4' && !i.internal) addrs.push(i.address);
    }));
  } catch (e) { /* ignore */ }
  console.log('Timetable sync server is running');
  console.log('  Open on this PC : http://localhost:' + PORT);
  addrs.forEach(a => console.log('  Open on phone   : http://' + a + ':' + PORT + '   (same Wi-Fi)'));
  if (!addrs.length) console.log('  (No LAN address detected)');
  console.log('  Data file       : ' + DATA_FILE);
});

server.on('error', err => {
  if (err && err.code === 'EADDRINUSE') {
    console.error('Port ' + PORT + ' is in use. Try: PORT=8788 node server.js');
  } else {
    console.error(err);
  }
  process.exit(1);
});
