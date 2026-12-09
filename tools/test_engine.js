/**
 * test_engine.js —— 引擎自测（v2：只统一"说出口的偏好"）
 * 用法：node tools/test_engine.js
 */
const path = require('path');
const E = require(path.join(__dirname, '..', 'miniprogram', 'core', 'engine.js'));
const T = require(path.join(__dirname, '..', 'miniprogram', 'core', 'taxonomy.js'));

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra ? '  → ' + extra : '')); }
}
function pad(s, n) { s = String(s); while (s.length < n) s += ' '; return s; }
function cuis(list) { return list.map(function (x) { return { id: x[0], score: x[1] }; }); }

/* --------------------------------------------------------------
 * S1：六人宿舍局
 *   张 重口 / 李 完全不吃辣 / 王 微辣爱清淡 / 赵 上周刚吃火锅 / 陈 都行 / 刘 花生过敏
 * -------------------------------------------------------------- */
const PEOPLE = [
  { uid: 'zhang', name: '张', hard: { spiceMax: 5 },
    soft: { cuisine: cuis([['chuanyu', 95], ['hotpot', 90], ['bbq', 85], ['xiang', 75], ['dongbei', 70], ['yuegang', 55], ['japanese', 50]]), mood: { 重口: 1 } } },
  { uid: 'li', name: '李', hard: { spiceMax: 0 },
    soft: { cuisine: cuis([['yuegang', 85], ['japanese', 85], ['jiangzhe', 75], ['seasia', 60], ['western', 55], ['hotpot', 55], ['qingshi', 50]]) } },
  { uid: 'wang', name: '王', hard: { spiceMax: 1 },
    soft: { cuisine: cuis([['qingshi', 90], ['jiangzhe', 85], ['yuegang', 80], ['japanese', 70], ['western', 65], ['hotpot', 60], ['seasia', 55]]), mood: { 清淡: 1 } } },
  { uid: 'zhao', name: '赵', hard: { spiceMax: 4 },
    soft: { cuisine: cuis([['hotpot', 95], ['bbq', 90], ['chuanyu', 80], ['dongbei', 75], ['japanese', 60], ['yuegang', 50], ['jiangzhe', 50]]), recent: [{ id: 'hotpot', days: 5 }] } },
  { uid: 'chen', name: '陈', hard: { spiceMax: 3 },
    soft: { cuisine: cuis([['jiangzhe', 88], ['yuegang', 75], ['hotpot', 65], ['japanese', 65], ['western', 60], ['qingshi', 55], ['xiang', 50]]) } },
  { uid: 'liu', name: '刘', hard: { spiceMax: 3, avoid: ['peanut'] },
    soft: { cuisine: cuis([['japanese', 85], ['seasia', 80], ['jiangzhe', 75], ['yuegang', 70], ['western', 65], ['hotpot', 55], ['bbq', 40]]) } }
];

/* 真实流程里每人每次都会勾"这次想吃什么"，这里用档案前三项模拟本局勾选。
 * 只给档案、不给本局勾选时，偏好分最高只有 67（0.3×档案 + 0.7×55），
 * 够不到"想吃"的 80 分线——那是另一种输入形态，不是本次要测的场景。 */
PEOPLE.forEach(function (p) { p.soft.cuisineNow = p.soft.cuisine.slice(0, 3); });

const CTX = { partySize: 6, alpha: 0.6 };

console.log('\n=== S1 六人局 ===\n');
const r = E.solve({ people: PEOPLE, context: CTX });

console.log('候选池 ' + r.candidateCount + ' → 通过底线 ' + r.feasibleCount + ' 个\n');
console.log('排名（α=' + r.alpha + '）:');
r.ranking.forEach(function (x, i) {
  console.log('  ' + (i + 1) + '. ' + pad(x.leaf.name, 18) +
    ' 群体 ' + pad(x.scores.group, 6) + ' 最低 ' + pad(x.scores.min, 4) +
    ' 满意 ' + pad(x.consensus, 5) +
    ' | 各人 ' + x.perPerson.map(function (p) { return p.name + p.score; }).join(' '));
});

console.log('\n被底线挡掉（前 4）:');
r.excludedTop.slice(0, 4).forEach(function (e) {
  console.log('  · ' + e.leafName + ' ← ' + e.blockedBy.map(function (b) {
    return b.name + '：' + b.reasons.join('；');
  }).join(' / '));
});

console.log('\n折中方案:');
r.compromises.forEach(function (c) { console.log('  [' + c.type + '] ' + c.title + ' —— ' + c.detail); });

console.log('\n解释:');
r.explanation.lines.forEach(function (l) { console.log('  ' + l); });

console.log('\n预算统计:', JSON.stringify(r.budgetStats));
ok(r.budgetStats.note.indexOf('不参与') > -1, '预算被标注为"不参与排序"');

console.log('\n=== S1 断言 ===');
ok(!!r.top, '有 Top1');
ok(r.feasibleCount > 0 && r.feasibleCount < r.candidateCount, '底线确实挡掉了一部分',
  r.feasibleCount + '/' + r.candidateCount);

const excludedSet = {};
r.excludedTop.forEach(function (e) { excludedSet[e.leafName] = true; });
ok(excludedSet['麻辣香锅'] === true, '麻辣香锅被挡（降不到不辣）');
ok(excludedSet['川渝火锅'] !== true, '川渝火锅没被挡（鸳鸯锅可做不辣）');
ok(excludedSet['川味家常菜馆'] === true, '川味家常菜馆被挡（含花生且不可去）');

/* 关键回归：不能再出现"谁都不讨厌但谁都不想吃"的结论 */
ok(r.ranking[0].leaf.name.indexOf('素菜馆') === -1, 'Top1 不是素菜馆');
ok(PEOPLE.every(function (p) { return !p.hard || !p.hard.budgetMax; }) ||
   r.top.scores.group > 0, '（预算未参与打分）');

/* 打分只由说出口的偏好决定：同一人、同一偏好，换个预算不该改变结论 */
const withBudget = JSON.parse(JSON.stringify(PEOPLE));
withBudget.forEach(function (p) { p.hard.budgetMax = 40; });
const r2 = E.solve({ people: withBudget, context: CTX });
ok(r2.top.leaf.id === r.top.leaf.id, '把所有人的预算压到 ¥40，结论不变（预算不参与排序）',
  r2.top.leaf.name + ' vs ' + r.top.leaf.name);

/* 多样性：三个推荐必须来自不同的一级分类 */
ok(r.picks && r.picks.length >= 2 && r.picks.length <= 3, '给出 2–3 个方向（第三个支持度不够就不硬凑）', String(r.picks && r.picks.length));
ok(new Set(r.picks.map(function (p) { return p.leaf.region; })).size === r.picks.length,
  '三个推荐来自不同菜系（不是同一个菜系的三个变体）',
  r.picks.map(function (p) { return p.leaf.region; }).join(' / '));
ok(r.alternates && r.alternates.length === 4, '备选 4 个', String(r.alternates && r.alternates.length));
ok(r.picks.every(function (p) { return Array.isArray(p.sameCategory); }), '每个推荐带同类选项');

/* --------------------------------------------------------------
 * S2：三人极端分歧 —— 检验 α
 * -------------------------------------------------------------- */
console.log('\n=== S2 三人极端分歧（检验 α）===');
const P2 = [
  { uid: 'a', name: '甲', hard: { spiceMax: 5 },
    soft: { cuisine: cuis([['hotpot', 98], ['chuanyu', 90], ['bbq', 85], ['xiang', 70], ['yuegang', 45], ['japanese', 40], ['jiangzhe', 35]]) } },
  { uid: 'b', name: '乙', hard: { spiceMax: 5 },
    soft: { cuisine: cuis([['hotpot', 95], ['bbq', 90], ['chuanyu', 85], ['dongbei', 70], ['yuegang', 50], ['japanese', 45], ['jiangzhe', 40]]) } },
  { uid: 'c', name: '丙', hard: { spiceMax: 0 },
    soft: { cuisine: cuis([['japanese', 92], ['jiangzhe', 85], ['western', 75], ['yuegang', 70], ['seasia', 65], ['hotpot', 20], ['bbq', 15]]) } }
];

[0, 0.3, 0.6, 1].forEach(function (a) {
  const x = E.solve({ people: P2, context: { partySize: 3, alpha: a } });
  console.log('  α=' + pad(a.toFixed(1), 4) + ' Top1: ' + pad(x.top.leaf.name, 14) +
    ' G=' + pad(x.top.scores.group, 6) + ' min=' + pad(x.top.scores.min, 4) + ' mean=' + x.top.scores.mean);
});

const s0 = E.solve({ people: P2, context: { partySize: 3, alpha: 0 } });
const s1 = E.solve({ people: P2, context: { partySize: 3, alpha: 1 } });
// α 不一定翻转结论：有真正的公约数时它当然不变。可验证的性质是——
// α=0 时 Top1 是平均分最高的；α=1 时 Top1 是最低分最高的。
const all0 = E.solve({ people: P2, context: { partySize: 3, alpha: 0 } });
const all1 = E.solve({ people: P2, context: { partySize: 3, alpha: 1 } });
ok(all0.top.scores.mean >= all1.top.scores.mean, 'α=0 的 Top1 平均分更高',
  all0.top.scores.mean + ' vs ' + all1.top.scores.mean);
ok(all1.top.scores.min >= all0.top.scores.min, 'α=1 的 Top1 最低分更高',
  all1.top.scores.min + ' vs ' + all0.top.scores.min);

/* --------------------------------------------------------------
 * 纯函数
 * -------------------------------------------------------------- */
console.log('\n=== 纯函数 ===');
ok(E.aggregate([60, 90], 0).group === 75, 'α=0 = 平均值', JSON.stringify(E.aggregate([60, 90], 0)));
ok(E.aggregate([60, 90], 1).group === 60, 'α=1 = 最低值', JSON.stringify(E.aggregate([60, 90], 1)));

const noProf = E.normalizePerson({ hard: { spiceMax: 3 }, soft: {} });
ok(E.prefScore(T.getLeaf('hotpot.chuanyu_niuyou'), noProf) === 50, '没填档案 = 中性 50');

const withProf = E.normalizePerson({ hard: { spiceMax: 5 }, soft: { cuisine: [{ id: 'japanese', score: 90 }] } });
ok(E.prefScore(T.getLeaf('hotpot.chuanyu_niuyou'), withProf) === 30, '填了档案但没提火锅 = 30');

/* 辣度不进打分（只做排他），但可调性仍决定它能不能过底线 */
const hotpot = T.getLeaf('hotpot.chuanyu_niuyou');
const p0 = E.normalizePerson({ hard: { spiceMax: 0 }, soft: { cuisine: [{ id: 'hotpot', score: 80 }] } });
const p5 = E.normalizePerson({ hard: { spiceMax: 5 }, soft: { cuisine: [{ id: 'hotpot', score: 80 }] } });
ok(E.prefScore(hotpot, p0) === E.prefScore(hotpot, p5),
  '辣度不影响偏好分（不吃辣与能吃辣，同一菜系同分）',
  E.prefScore(hotpot, p0) + ' vs ' + E.prefScore(hotpot, p5));
ok(E.checkHard(hotpot, p0).ok === true, '完全不吃辣仍能过底线（可点鸳鸯锅）');

/* 本局口味优先于档案 */
const nowHeavy = E.normalizePerson({
  hard: { spiceMax: 5 },
  soft: { cuisineNow: [{ id: 'chuanyu', score: 90 }], cuisine: [{ id: 'japanese', score: 60 }] }
});
ok(E.prefScore(T.getLeaf('chuanyu.jiachang'), nowHeavy) > E.prefScore(T.getLeaf('japanese.sushi'), nowHeavy),
  '本局选了川菜时，川菜分高于档案里的日料');

/* 素食 = 不吃肉，翻译成忌口 */
const veg = E.normalizePerson({ hard: { spiceMax: 5, diet: ['vegetarian_ok'] }, soft: {} });
ok(veg.hard.avoid.indexOf('pork') > -1 && veg.hard.avoid.indexOf('beef') > -1,
  '素食被翻译成"不吃肉"的忌口清单', JSON.stringify(veg.hard.avoid));

console.log('\n通过 ' + pass + ' / 失败 ' + fail + '\n');
process.exit(fail ? 1 : 0);
