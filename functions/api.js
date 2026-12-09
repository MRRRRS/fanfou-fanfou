/**
 * functions/api.js —— EdgeOne Pages 边缘函数（V8 运行时）
 * ------------------------------------------------------------------
 * 和 server/index.js 提供**同一套接口**，区别只在存储：
 *   Node 版 → server/data.json
 *   这里   → EdgeOne KV
 *
 * 接口约定（与前端一致）：
 *   POST /api   body: { a: 'get'|'post'|'del', p: '/api/...', b: {...} }
 *
 * 存储键：
 *   meals:<id>    局
 *   rooms:<id>    周边局
 *   shares:<id>   结果快照
 *
 * 注意：
 *   - 边缘函数没有 fs、不能 require npm 包，只能用 Web API + KV
 *   - KV 的值只能是字符串，所以全部 JSON.stringify
 *   - KV 是最终一致的（官方说约 60 秒全球同步），
 *     所以"加入"这类写操作会把**写成功后的对象直接返回**，
 *     让发起方立刻看到正确结果，不依赖下次读取
 * ------------------------------------------------------------------
 */

/* ---------------- 工具 ---------------- */

function json(data, code) {
  return new Response(JSON.stringify(data), {
    status: code || 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': 'no-store'
    }
  });
}

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

/** 从 env 里找出 KV 绑定（不同项目绑定名可能不同，自动识别） */
function findKV(env) {
  if (!env) return null;
  const keys = Object.keys(env);
  for (let i = 0; i < keys.length; i++) {
    const v = env[keys[i]];
    if (v && typeof v.get === 'function' && typeof v.put === 'function') return v;
  }
  return null;
}

/** KV.list 的返回结构各家略有差异，这里都兼容 */
function keysOf(res) {
  if (!res) return [];
  const arr = res.keys || res.list || res;
  if (!Array.isArray(arr)) return [];
  return arr.map(function (k) {
    return typeof k === 'string' ? k : (k.name || k.key || '');
  }).filter(Boolean);
}

async function readAll(kv, prefix) {
  const out = [];
  let cursor = null;

  for (let page = 0; page < 20; page++) {
    const params = { prefix: prefix, limit: 256 };
    if (cursor) params.cursor = cursor;

    let res = null;
    try { res = await kv.list(params); } catch (e) { break; }

    const keys = keysOf(res);
    if (!keys.length) break;

    const vals = await Promise.all(keys.map(function (k) { return kv.get(k); }));
    vals.forEach(function (v) {
      if (!v) return;
      try { out.push(JSON.parse(v)); } catch (e) { /* 跳过坏数据 */ }
    });

    cursor = res && (res.cursor || res.nextCursor);
    if (!cursor) break;
  }
  return out;
}

async function getObj(kv, key) {
  const v = await kv.get(key);
  if (!v) return null;
  try { return JSON.parse(v); } catch (e) { return null; }
}

async function putObj(kv, key, obj) {
  await kv.put(key, JSON.stringify(obj));
}

/* ---------------- 业务 ---------------- */

async function dispatch(method, pathname, body, kv) {
  const parts = String(pathname || '').replace(/^\/api\/?/, '').split('/').filter(Boolean);
  const kind = parts[0];
  const id = parts[1];
  const action = parts[2];

  /* 全量：前端首次加载和轮询都用它 */
  if (kind === 'all' && method === 'GET') {
    const meals = await readAll(kv, 'meals:');
    const rooms = await readAll(kv, 'rooms:');
    return json({ meals: meals, rooms: rooms });
  }

  /* 结果快照 */
  if (kind === 'shares') {
    if (method === 'POST') {
      if (!body || !body.payload) return json({ error: 'missing payload' }, 400);
      const sid = 's' + uid() + uid();
      await putObj(kv, 'shares:' + sid, { id: sid, payload: body.payload, createdAt: Date.now() });
      return json({ id: sid });
    }
    if (method === 'GET' && id) {
      const s = await getObj(kv, 'shares:' + id);
      return s ? json(s) : json({ error: 'no such share' }, 404);
    }
  }

  /* 改昵称：把这个 uid 在局和房间里出现的名字一起改掉 */
  if (kind === 'rename' && method === 'POST') {
    const u = body && body.uid, n = body && body.name;
    if (!u || !n) return json({ error: 'missing uid/name' }, 400);

    let touched = 0;
    const meals = await readAll(kv, 'meals:');
    const rooms = await readAll(kv, 'rooms:');

    for (const m of meals) {
      let dirty = false;
      (m.members || []).forEach(function (mb) {
        if (mb && mb.uid === u) { mb.name = n; dirty = true; touched++; }
      });
      if (dirty) await putObj(kv, 'meals:' + m.id, m);
    }
    for (const r of rooms) {
      let dirty = false;
      (r.members || []).forEach(function (mb) {
        if (mb && mb.uid === u) { mb.name = n; dirty = true; touched++; }
      });
      if (dirty) await putObj(kv, 'rooms:' + r.id, r);
    }
    return json({ ok: true, touched: touched });
  }

  if (kind !== 'meals' && kind !== 'rooms') return json({ error: 'not found' }, 404);

  const prefix = kind + ':';

  /* 新建 */
  if (method === 'POST' && !id) {
    if (!body || !body.title) return json({ error: '缺少 title' }, 400);
    const nid = body.id || (kind === 'meals' ? 'm' : 'r') + uid();
    const obj = Object.assign({}, body, { id: nid, createdAt: Date.now() });
    obj.members = Array.isArray(obj.members) ? obj.members : [];
    await putObj(kv, prefix + nid, obj);
    return json(obj);
  }

  if (!id) return json({ error: 'bad path' }, 400);

  const key = prefix + id;
  const obj = await getObj(kv, key);
  if (!obj) return json({ error: 'no such ' + kind }, 404);

  /* 单个：查 / 删 */
  if (!action) {
    if (method === 'GET') return json(obj);
    if (method === 'DELETE') {
      await kv.delete(key);
      return json({ ok: true });
    }
  }

  /* 加入：先写后返回，发起方立刻拿到最新成员，不等 KV 同步 */
  if (action === 'join' && method === 'POST') {
    const m = body && body.member;
    if (!m || !m.uid) return json({ error: '缺少 member' }, 400);

    obj.members = obj.members || [];
    if (obj.members.some(function (x) { return x.uid === m.uid; })) return json(obj);
    if (obj.max && obj.members.length >= obj.max) return json({ error: 'full' }, 409);

    obj.members.push(m);
    await putObj(kv, key, obj);
    return json(obj);
  }

  /* 退出 */
  if (action === 'leave' && method === 'POST') {
    const u = body && body.uid;
    obj.members = (obj.members || []).filter(function (x) { return x.uid !== u; });
    await putObj(kv, key, obj);
    return json(obj);
  }

  /* 更新白名单字段 */
  if (action === 'update' && method === 'POST') {
    const allow = ['title', 'slots', 'area', 'place', 'max', 'status', 'decided', 'topic', 'type', 'lat', 'lng', 'visibility'];
    allow.forEach(function (k) {
      if (body && body[k] !== undefined) obj[k] = body[k];
    });
    await putObj(kv, key, obj);
    return json(obj);
  }

  return json({ error: 'unknown action' }, 404);
}

/* ---------------- 入口 ---------------- */

async function handle(req, env) {
  try {
    if (req.method === 'OPTIONS') return json({ ok: true });

    const kv = findKV(env);
    if (!kv) return json({ error: 'KV 未绑定：请在 EdgeOne Pages 项目里创建并绑定 KV 存储' }, 500);

    let envl = null;
    if (req.method === 'POST') {
      try { envl = await req.json(); } catch (e) { envl = null; }
    }

    /* 单入口形态 */
    if (envl && envl.a) {
      const method = envl.a === 'del' ? 'DELETE' : (envl.a === 'get' ? 'GET' : 'POST');
      const p = String(envl.p || '/api/all');
      if (p.indexOf('/api') !== 0) return json({ error: 'bad path' }, 400);
      return await dispatch(method, p, envl.b, kv);
    }

    /* 兼容直接访问 /api/xxx（方便浏览器里调试） */
    const url = new URL(req.url);
    return await dispatch(req.method, url.pathname, null, kv);
  } catch (e) {
    return json({ error: String(e && e.message || e) }, 500);
  }
}

export async function onRequest(context) {
  return handle(context.request, context.env);
}

export default function (context) {
  return handle(context.request, context.env);
}
