/**
 * server/index.js —— 饭否饭否 · 正式版服务端（极简）
 * ------------------------------------------------------------------
 * 一个进程同时做两件事：
 *   1. 静态托管 demo/index.html（前端）
 *   2. 提供 /api/* 的读写接口（多人共享同一份数据）
 *
 * 存储：server/data.json（首次运行自动创建）
 * 零依赖：只用 Node 内置模块，node server/index.js 就能跑。
 *
 * 设计取舍：
 *   - 只做"存一份 JSON"，业务逻辑（打分、聚合、推荐）仍在客户端 engine.js 里
 *   - 只有"加入 / 退出"这类并发操作走服务端原子追加，避免你和我同时点导致互相覆盖
 * ------------------------------------------------------------------
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DEMO = path.join(ROOT, 'demo');
const DB = path.join(__dirname, 'data.json');
const PORT = Number(process.env.PORT) || 8080;

/* ---------------- 存储 ---------------- */

let db = { meals: {}, rooms: {}, shares: {} };

function loadDb() {
  try {
    const raw = fs.readFileSync(DB, 'utf8');
    const d = JSON.parse(raw);
    db.meals = d.meals || {};
    db.rooms = d.rooms || {};
    db.shares = d.shares || {};
  } catch (e) {
    db = { meals: {}, rooms: {}, shares: {} };
  }
}

let saveTimer = null;
function saveDb() {
  // 合并短时间内的多次写入，避免频繁落盘
  if (saveTimer) return;
  saveTimer = setTimeout(function () {
    saveTimer = null;
    try { fs.writeFileSync(DB, JSON.stringify(db, null, 2), 'utf8'); } catch (e) {}
  }, 150);
}

loadDb();

/* ---------------- 工具 ---------------- */

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readBody(req, cb) {
  let raw = '';
  req.on('data', function (c) { raw += c; if (raw.length > 2e6) req.destroy(); });
  req.on('end', function () {
    try { cb(JSON.parse(raw || '{}')); } catch (e) { cb(null); }
  });
}

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function listOf(store) {
  return Object.keys(store).map(function (k) { return store[k]; })
    .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
}

/* ---------------- 接口 ---------------- */

function handleApi(req, res, pathname, query) {
  const parts = pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
  const [kind, id, action] = parts;          // 例：meals / m123 / join

  if (req.method === 'OPTIONS') return send(res, 200, { ok: true });

  /* 全量拉取：前端每次刷新用它对齐 */
  if (kind === 'all' && req.method === 'GET') {
    return send(res, 200, { meals: listOf(db.meals), rooms: listOf(db.rooms) });
  }

  /* 结果快照：分享卡片用它，链接里只带一个短 id */
  if (kind === 'shares') {
    if (req.method === 'POST') {
      return readBody(req, function (body) {
        if (!body || !body.payload) return send(res, 400, { error: 'missing payload' });
        const sid = 's' + uid() + uid();
        db.shares[sid] = { id: sid, payload: body.payload, createdAt: Date.now() };
        // 只保留最近 200 份，防止无限增长
        const ids = Object.keys(db.shares).sort(function (a, b) {
          return db.shares[a].createdAt - db.shares[b].createdAt;
        });
        while (ids.length > 200) delete db.shares[ids.shift()];
        saveDb();
        send(res, 200, { id: sid });
      });
    }
    if (req.method === 'GET' && id) {
      const s = db.shares[id];
      return s ? send(res, 200, s) : send(res, 404, { error: 'no such share' });
    }
  }

  /* 改昵称：把这个 uid 在所有局里出现的名字一起改掉 */
  if (kind === 'rename' && req.method === 'POST') {
    return readBody(req, function (body) {
      const u = body && body.uid, n = body && body.name;
      if (!u || !n) return send(res, 400, { error: 'missing uid/name' });
      let touched = 0;
      ['meals', 'rooms'].forEach(function (k) {
        Object.keys(db[k]).forEach(function (id) {
          const obj = db[k][id];
          (obj.members || []).forEach(function (m) {
            if (m && m.uid === u) { m.name = n; touched++; }
          });
          if (obj.hostId === u) obj.host = n;
        });
      });
      saveDb();
      send(res, 200, { ok: true, touched: touched });
    });
  }

  /* 新建 */
  if ((kind === 'meals' || kind === 'rooms') && req.method === 'POST' && !id) {
    return readBody(req, function (body) {
      if (!body || !body.title) return send(res, 400, { error: '缺少 title' });
      const nid = body.id || (kind === 'meals' ? 'm' : 'r') + uid();
      const obj = Object.assign({}, body, { id: nid, createdAt: Date.now() });
      obj.members = Array.isArray(obj.members) ? obj.members : [];
      db[kind][nid] = obj;
      saveDb();
      send(res, 200, obj);
    });
  }

  const store = (kind === 'meals' || kind === 'rooms') ? db[kind] : null;
  if (!store) return send(res, 404, { error: 'not found' });

  /* 单个 */
  if (id && !action) {
    if (req.method === 'GET') {
      const obj = store[id];
      return obj ? send(res, 200, obj) : send(res, 404, { error: 'no such ' + kind });
    }
    if (req.method === 'DELETE') {
      delete store[id];
      saveDb();
      return send(res, 200, { ok: true });
    }
  }

  const obj = id ? store[id] : null;
  if (!obj) return send(res, 404, { error: 'no such ' + kind });

  /* 加入：服务端原子追加，避免多人同时加入互相覆盖 */
  if (action === 'join' && req.method === 'POST') {
    return readBody(req, function (body) {
      const m = body && body.member;
      if (!m || !m.uid) return send(res, 400, { error: '缺少 member' });
      obj.members = obj.members || [];
      if (obj.members.some(function (x) { return x.uid === m.uid; })) {
        return send(res, 200, obj);   // 已经在里面，幂等
      }
      if (obj.max && obj.members.length >= obj.max) {
        return send(res, 409, { error: 'full' });
      }
      obj.members.push(m);
      saveDb();
      send(res, 200, obj);
    });
  }

  /* 退出 */
  if (action === 'leave' && req.method === 'POST') {
    return readBody(req, function (body) {
      const u = body && body.uid;
      obj.members = (obj.members || []).filter(function (x) { return x.uid !== u; });
      saveDb();
      send(res, 200, obj);
    });
  }

  /* 更新状态（完结、改时间等）：只允许改白名单字段 */
  if (action === 'update' && req.method === 'POST') {
    return readBody(req, function (body) {
      const allow = ['title', 'slots', 'area', 'place', 'max', 'status', 'decided', 'topic', 'type', 'lat', 'lng', 'visibility'];
      allow.forEach(function (k) {
        if (body && body[k] !== undefined) obj[k] = body[k];
      });
      saveDb();
      send(res, 200, obj);
    });
  }

  return send(res, 404, { error: 'unknown action' });
}

/* ---------------- 静态文件 ---------------- */

function serveStatic(req, res, pathname) {
  let p = decodeURIComponent(pathname);
  if (p === '/') p = '/index.html';

  const file = path.join(DEMO, p);
  if (file.indexOf(DEMO) !== 0) { res.writeHead(403); return res.end('forbidden'); }

  fs.readFile(file, function (err, buf) {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('404'); }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    res.end(buf);
  });
}

/* ---------------- 启动 ---------------- */

/**
 * 前端统一请求 POST /api，body 是 {a:'get'|'post'|'del', p:原路径, b:请求体}。
 * 这里把它翻译回原来的 REST 语义，复用 handleApi；这样同一份前端既能跑在
 * Node（本地/云主机），也能跑在 EdgeOne 边缘函数上。
 */
function fakeReq(method, bodyJson) {
  const { Readable } = require('stream');
  const r = new Readable({ read() {} });
  r.method = method;
  setImmediate(function () {
    if (bodyJson) r.push(JSON.stringify(bodyJson));
    r.push(null);
  });
  return r;
}

http.createServer(function (req, res) {
  const u = new URL(req.url || '/', 'http://localhost');

  // 单入口：POST /api
  if (u.pathname === '/api') {
    if (req.method === 'OPTIONS') return send(res, 200, { ok: true });
    return readBody(req, function (env) {
      if (!env || !env.a) return send(res, 400, { error: 'bad envelope' });
      const method = env.a === 'del' ? 'DELETE' : (env.a === 'get' ? 'GET' : 'POST');
      const p = String(env.p || '/api/all');
      if (p.indexOf('/api') !== 0) return send(res, 400, { error: 'bad path' });
      return handleApi(fakeReq(method, env.b), res, p, new URLSearchParams());
    });
  }

  // 兼容旧的 REST 路径（/api/all、/api/meals/xxx 等），便于直接用 curl 调试
  if (u.pathname.indexOf('/api/') === 0) return handleApi(req, res, u.pathname, u.searchParams);

  return serveStatic(req, res, u.pathname);
}).listen(PORT, function () {
  console.log('饭否饭否 —— 正式版（网页 + 共享存储）');
  console.log('  打开：      http://localhost:' + PORT);
  console.log('  数据文件：  server/data.json');
  console.log('  现有饭局：  ' + Object.keys(db.meals).length + ' 个');
});
