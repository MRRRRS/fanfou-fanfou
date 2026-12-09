/**
 * test_parse.js —— 规则解析器准确率测试（报告 §4.4 用）
 * 用法：node tools/test_parse.js
 *
 * 分两组，分别报告：
 *   base        —— 常见说法，规则是为这些形态写的（反映"覆盖主流表达"的能力）
 *   generalize  —— 没专门写规则的句子（反映规则法的上限，也是接入大模型的理由）
 */
const path = require('path');
const P = require(path.join(__dirname, '..', 'miniprogram', 'core', 'parse.js'));

const BASE = [
  { text: '随便，别太辣', exp: { spiceMax: 1 } },
  { text: '我不吃辣', exp: { spiceMax: 0 } },
  { text: '一点辣都吃不了', exp: { spiceMax: 0 } },
  { text: '能吃辣，越辣越好', exp: { spiceMax: 5, mood: ['重口'] } },
  { text: '微辣就好', exp: { spiceMax: 1 } },
  { text: '中辣可以', exp: { spiceMax: 3 } },
  { text: '别放辣椒', exp: { spiceMax: 0 } },

  { text: '人均别超 80', exp: { budget: 80 } },
  { text: '人均不超过一百', exp: { budget: 100 } },
  { text: '100 以内', exp: { budget: 100 } },
  { text: '预算大概五十块', exp: { budget: 50 } },
  { text: '人均 120 以下吧', exp: { budget: 120 } },

  { text: '我花生过敏', exp: { avoid: ['peanut'] } },
  { text: '不吃香菜', exp: { avoid: ['cilantro'] } },
  { text: '对海鲜过敏', exp: { avoid: ['seafood'] } },
  { text: '不吃内脏', exp: { avoid: ['offal'] } },
  { text: '我不吃猪肉', exp: { avoid: ['pork'] } },
  { text: '我吃素', exp: { avoid: ['pork', 'beef', 'lamb', 'poultry', 'seafood', 'shellfish', 'offal'] } },

  { text: '想吃火锅', exp: { cuisineCat: ['hotpot'] } },
  { text: '来点日料吧', exp: { cuisineCat: ['japanese'] } },
  { text: '想吃川菜', exp: { cuisineCat: ['chuanyu'] } },
  { text: '今天想吃烤肉', exp: { cuisineAny: true } },
  { text: '想吃螺蛳粉', exp: { cuisineLeaf: ['jiancan.luosifen'] } },
  { text: '来份烧鸟', exp: { cuisineLeaf: ['japanese.yakitori'] } },

  { text: '上周刚吃过火锅', exp: { recent: ['hotpot'] } },
  { text: '前天刚吃日料', exp: { recent: ['japanese'] } },
  { text: '上周刚吃过火锅，这次想吃日料', exp: { recent: ['hotpot'], cuisineCat: ['japanese'] } },

  { text: '都行', exp: { vague: true } },
  { text: '随便', exp: { vague: true } },
  { text: '听你们的', exp: { vague: true } },

  { text: '我不太能吃辣，人均别过 100，上周刚吃过火锅', exp: { spiceMax: 1, budget: 100, recent: ['hotpot'] } },
  { text: '想吃川菜，越辣越好，人均一百以内', exp: { cuisineCat: ['chuanyu'], spiceMax: 5, budget: 100 } }
];

const GENERALIZE = [
  { text: '我最近在减肥，想吃点清淡的', exp: { mood: ['清淡'] } },
  { text: '香菜葱花都不行', exp: { avoid: ['cilantro', 'onion'] } },
  { text: '有没有那种不辣的火锅', exp: { spiceMax: 0 } },
  { text: '怕辣，但想尝尝川菜', exp: { spiceMax: 1, cuisineCat: ['chuanyu'] } },
  { text: '别整那些花里胡哨的，随便吃点', exp: { vague: true } },
  { text: '我们六个人，最好能坐包间', exp: {} },
  { text: '上周吃太腻了，这次换换', exp: {} },
  { text: '想吃点热乎的', exp: {} },
  { text: '我不喝酒', exp: {} },
  { text: '海鲜过敏，别的随便', exp: { avoid: ['seafood'] } }
];

function runGroup(name, list) {
  let total = 0, hit = 0, caseOk = 0;
  const fails = [];

  list.forEach(function (c) {
    const r = P.parse(c.text);
    const e = c.exp || {};
    let cTotal = 0, cHit = 0;

    function cmp(field, want, got) {
      cTotal++; total++;
      if (JSON.stringify(want) === JSON.stringify(got)) { cHit++; hit++; }
      else fails.push({ text: c.text, field: field, want: want, got: got });
    }

    if (e.spiceMax !== undefined) cmp('spiceMax', e.spiceMax, r.hard.spiceMax);
    if (e.budget !== undefined) cmp('budget', e.budget, r.budget);
    if (e.avoid) cmp('avoid', e.avoid.slice().sort(), (r.hard.avoid || []).slice().sort());
    if (e.cuisineCat) cmp('cuisineCat', e.cuisineCat.slice().sort(), (r.soft.cuisine || []).map(function (x) { return x.id; }).sort());
    if (e.cuisineLeaf) cmp('cuisineLeaf', e.cuisineLeaf.slice().sort(), (r.soft.cuisine || []).map(function (x) { return x.id; }).sort());
    if (e.cuisineAny) cmp('cuisineAny', true, (r.soft.cuisine || []).length > 0);
    if (e.recent) cmp('recent', e.recent.slice().sort(), (r.soft.avoidRecent || []).slice().sort());
    if (e.mood) cmp('mood', e.mood.slice().sort(), Object.keys(r.soft.mood || {}).sort());
    if (e.vague !== undefined) cmp('vague', e.vague, !!r.vague);

    if (cTotal === 0 || cHit === cTotal) caseOk++;
  });

  return { name: name, cases: list.length, total: total, hit: hit, caseOk: caseOk, fails: fails };
}

const groups = [runGroup('base', BASE), runGroup('generalize', GENERALIZE)];

console.log('=== 解析准确率 ===\n');
let allTotal = 0, allHit = 0;
groups.forEach(function (g) {
  allTotal += g.total; allHit += g.hit;
  console.log(g.name === 'base' ? '【常用说法】' : '【泛化组：未针对性写规则】');
  console.log('  用例 ' + g.cases + ' 条 / 字段 ' + g.total +
    ' → 字段准确率 ' + g.hit + '/' + g.total + ' = ' +
    (g.total ? (g.hit / g.total * 100).toFixed(1) : '0') + '%' +
    '，整句全对 ' + g.caseOk + '/' + g.cases);
  console.log('');
});

console.log('两组合计：' + allHit + '/' + allTotal + ' = ' +
  (allHit / allTotal * 100).toFixed(1) + '%\n');

groups.forEach(function (g) {
  if (!g.fails.length) return;
  console.log('--- ' + g.name + ' 失败明细 ---');
  g.fails.forEach(function (f) {
    console.log('  「' + f.text + '」 ' + f.field + '  期望 ' + JSON.stringify(f.want) +
      ' / 实际 ' + JSON.stringify(f.got));
  });
  console.log('');
});
