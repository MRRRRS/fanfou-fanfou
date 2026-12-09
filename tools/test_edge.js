/**
 * test_edge.js —— 在本地模拟 EdgeOne 边缘函数（V8 语义）+ 假 KV
 * 用法：node tools/test_edge.js
 *
 * Node 18+ 自带 Request/Response，所以可以直接跑 functions/api.js 的逻辑，
 * 只把 KV 换成一个内存实现。
 */
const fs = require('fs');
const path = require('path');
const os = require('os');

const SRC = path.join(__dirname, '..', 'functions', 'api.js');
const TMP = path.join(os.tmpdir(), 'edge_api_' + Date.now() + '.mjs');

// 把源文件复制成 .mjs，让 node 按 ESM 加载
fs.copyFileSync(SRC, TMP);

/* 内存版 KV，接口对齐 EdgeOne */
function makeKV() {
  const store = new Map();
  return {
    async get(k) { return store.has(k) ? store.get(k) : null; },
    async put(k, v) { store.set(k, String(v)); },
    async delete(k) { store.delete(k); },
    async list(opt) {
      const prefix = (opt && opt.prefix) || '';
      const keys = [...store.keys()].filter(k => k.startsWith(prefix)).sort();
      return { keys: keys, complete: true };
    },
    _dump() { return store; }
  };
}

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra ? '  → ' + extra : '')); }
}

(async function () {
  const mod = await import('file://' + TMP.replace(/\\/g, '/'));
  const handler = mod.default;

  const kv = makeKV();
  const env = { KV: kv };

  const call = async function (a, p, b) {
    const req = new Request('http://localhost/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ a: a, p: p, b: b || null })
    });
    const res = await handler({ request: req, env: env });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch (e) { data = text; }
    return { status: res.status, data: data };
  };

  console.log('\n=== 边缘函数自测 ===\n');

  let r = await call('get', '/api/all');
  ok(r.status === 200 && Array.isArray(r.data.meals), '空库能返回 {meals, rooms}');

  r = await call('post', '/api/meals', {
    title: '周五聚', slots: ['周五 18:30'], max: 4,
    members: [{ uid: 'uA', name: '阿明', taste: [{ id: 'hotpot', score: 90 }], spiceMax: 3 }]
  });
  const mid = r.data && r.data.id;
  ok(!!mid, '建局成功', JSON.stringify(r.data).slice(0, 80));

  r = await call('get', '/api/meals/' + mid);
  ok(r.data && r.data.title === '周五聚', '单局能查到');

  r = await call('post', '/api/meals/' + mid + '/join', {
    member: { uid: 'uB', name: '小林', taste: [{ id: 'japanese', score: 90 }], spiceMax: 1 }
  });
  ok(r.data && r.data.members.length === 2, '加入后成员变 2 人',
    String(r.data && r.data.members && r.data.members.length));

  r = await call('post', '/api/meals/' + mid + '/join', {
    member: { uid: 'uB', name: '小林' }
  });
  ok(r.data && r.data.members.length === 2, '重复加入是幂等的');

  r = await call('post', '/api/meals/' + mid + '/leave', { uid: 'uB' });
  ok(r.data && r.data.members.length === 1, '退出后成员变 1 人');

  r = await call('post', '/api/meals/' + mid + '/update', { status: 'done', decided: '火锅' });
  ok(r.data && r.data.status === 'done', '更新状态生效');

  r = await call('post', '/api/rename', { uid: 'uA', name: '新名字' });
  ok(r.data && r.data.touched >= 1, '改名影响了成员');

  r = await call('get', '/api/meals/' + mid);
  ok(r.data && r.data.members[0].name === '新名字', '改名已落库');

  r = await call('post', '/api/shares', { payload: { t: '周五聚', n: 4 } });
  const sid = r.data && r.data.id;
  ok(!!sid, '分享快照已创建');

  r = await call('get', '/api/shares/' + sid);
  ok(r.data && r.data.payload && r.data.payload.t === '周五聚', '分享快照能取回');

  r = await call('post', '/api/rooms', {
    title: '周边烧烤', type: 'bbq', place: '后街', slots: ['周五 20:00'], max: 4,
    members: [{ uid: 'uA', name: '新名字' }], lat: 30.2, lng: 120.1
  });
  const rid = r.data && r.data.id;
  ok(!!rid, '周边局创建成功');

  r = await call('get', '/api/all');
  ok(r.data.meals.length === 1 && r.data.rooms.length === 1, '全量返回 1 局 1 房间',
    'meals=' + r.data.meals.length + ' rooms=' + r.data.rooms.length);

  r = await call('del', '/api/meals/' + mid);
  ok(r.data && r.data.ok, '删除局成功');
  r = await call('get', '/api/all');
  ok(r.data.meals.length === 0, '删除后全量为空');

  r = await call('get', '/api/meals/' + mid);
  ok(r.status === 404, '删除后单查 404');

  fs.unlinkSync(TMP);
  console.log('\n通过 ' + pass + ' / 失败 ' + fail + '\n');
  process.exit(fail ? 1 : 0);
})();
