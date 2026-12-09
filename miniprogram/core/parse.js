/**
 * parse.js —— 一句话 → 结构化约束（规则版）
 * ------------------------------------------------------------------
 * 两个用途：
 *   1. Demo 里没有 API key 也能跑（断网可演示）
 *   2. 大模型解析失败时的兜底路径
 *
 * 输出结构与 engine.mergePerson 对齐：
 *   { hard: { spiceMax?, avoid: [] }, soft: { cuisine: [], mood: {}, avoidRecent: [] },
 *     budget: number|null, missing: [], confidence: 0-1, hits: [] }
 *
 * 注意：这里只做"抽取"，不做"推断"。
 * 用户没说的东西一律不给默认值，交给档案去填。
 * ------------------------------------------------------------------
 */

const T = require('./taxonomy.js');

/* 辣度表达 */
/** 顺序敏感：先匹配"完全不吃"，再匹配"少吃"，最后才是"能吃" */
const SPICE_RULES = [
  { re: /(完全不吃辣|一点辣都不吃|一点辣都吃不了|不能吃一点辣|不能吃辣|不吃辣|受不了辣|吃不了辣|辣一点都不行|不要辣|别放辣椒|不放辣椒|不要辣椒|别放辣|(吃辣|辣)[，,s]*一点都不行|一点辣都不行)/, v: 0 },
  { re: /(只能吃微辣|不太能吃辣|不太能辣|别太辣|不要太辣|少放辣|微辣就好|最多微辣|怕辣)/, v: 1 },
  { re: /(小辣|可以吃点辣|能吃点辣)/, v: 2 },
  { re: /(中辣)/, v: 3 },
  { re: /(很能吃辣|无辣不欢|越辣越好|重辣)/, v: 5 }
];

/* 忌口 / 过敏：统一用「不吃/不要/不放/过敏」+ 成分名，避免一条条写死 */
const AVOID_WORDS = [
  ['花生', 'peanut'], ['坚果', 'tree_nut'], ['海鲜', 'seafood'], ['贝类', 'shellfish'],
  ['贝壳', 'shellfish'], ['乳制品', 'dairy'], ['牛奶', 'dairy'], ['麸质', 'gluten'],
  ['鸡蛋', 'egg'], ['内脏', 'offal'], ['猪肉', 'pork'], ['牛肉', 'beef'],
  ['羊肉', 'lamb'], ['香菜', 'cilantro'], ['葱', 'onion'], ['蒜', 'garlic'],
  ['生食', 'raw']
];

const NEG = '(?:不吃|不要|不放|别放|不能吃|不碰|忌口|过敏于)';
const AVOID_RULES = AVOID_WORDS.map(function (pair) {
  return { re: new RegExp(NEG + pair[0] + '|对?' + pair[0] + '过敏|' + pair[0] + '过敏'), v: pair[1] };
});

/* 素食：翻译成"不吃肉"清单，与引擎保持一致 */
const VEG_RE = /(吃素|素食|不吃肉|全素|蛋奶素)/;

/* 预算："人均别超 80" "80 以内" "不超过一百" */
const CN_NUM = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };

function parseNumber(s) {
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  // 百以内的中文数字：八十、一百、一百二
  let total = 0;
  if (s.indexOf('百') > -1) {
    const parts = s.split('百');
    const h = parts[0] ? (CN_NUM[parts[0]] || 1) : 1;
    total = h * 100;
    if (parts[1]) {
      const rest = parts[1].replace(/十/g, '');
      if (parts[1].indexOf('十') > -1) total += 10 * (CN_NUM[parts[1][0]] || 1);
      else if (rest) total += CN_NUM[rest[0]] || 0;
    }
    return total;
  }
  let m = s.match(/^([一二两三四五六七八九])?十([一二三四五六七八九])?$/);
  if (m) return (m[1] ? CN_NUM[m[1]] : 1) * 10 + (m[2] ? CN_NUM[m[2]] : 0);
  if (CN_NUM[s]) return CN_NUM[s];
  return null;
}

function parseBudget(text) {
  const patterns = [
    /人均[^\d一二两三四五六七八九十百]{0,4}([\d]+|[一二两三四五六七八九十百]+)/,
    /(?:别|不要|不能)?(?:超过|超|高于|多于)[^\d一二两三四五六七八九十百]{0,3}([\d]+|[一二两三四五六七八九十百]+)/,
    /([\d]+|[一二两三四五六七八九十百]+)\s*(?:块|元|洋|rmb)?\s*(?:以内|以下|之内|封顶)/,
    /(?:预算|人均|大概|差不多)[^\d一二两三四五六七八九十百]{0,6}([\d]+|[一二两三四五六七八九十百]+)\s*(?:块|元)?/
  ];
  for (let i = 0; i < patterns.length; i++) {
    const m = text.match(patterns[i]);
    if (m) {
      const n = parseNumber(m[1]);
      if (n && n >= 5 && n <= 2000) return n;
    }
  }
  return null;
}

/* 本局指令 */
const NEGATIVE_MOOD = /(不吃辣|不太能吃辣|不能吃辣|别太辣|不要辣|怕辣|吃不了辣)/;

function parseMood(text) {
  const mood = {};
  if (/(清淡|想吃得清淡|别太油|不油腻|少油)/.test(text)) mood['清淡'] = 1;
  // 有否定说法时不判"想吃辣"，否则"别太辣"会被读成"想吃辣"
  if (!NEGATIVE_MOOD.test(text) && /(重口|想吃辣|越辣越好|无辣不欢|重辣)/.test(text)) mood['重口'] = 1;
  if (/(想喝汤|喝点汤|要有汤)/.test(text)) mood['想喝汤'] = 1;
  if (/(不想吃火锅|别吃火锅|不要火锅|不要吃火锅)/.test(text)) mood['不要火锅'] = 1;
  return mood;
}

/** 匹配"刚吃过X"的那一段（同时供 parseCuisine 排除用） */
function recentSegment(text) {
  const m = text.match(/(刚吃过|刚吃|上周|昨天|前天|最近|前几天|连着吃了|又吃)[^，。；]{0,12}/);
  return m ? m[0] : '';
}

/* 近期重复："上周刚吃过火锅" —— 这是"这次别推"，不是"想吃" */
function parseRecent(text) {
  const out = [];
  const scope = recentSegment(text);
  if (!scope) return out;

  const hits = T.matchText(scope);
  for (let i = 0; i < hits.length; i++) {
    const h = hits[i];
    // 类目命中也要收（"火锅"在词典里是类目，不是某个叶子）
    const id = h.kind === 'category' ? h.id : (T.getLeaf(h.id) ? T.getLeaf(h.id).categoryId : null);
    if (id && out.indexOf(id) === -1) out.push(id);
  }
  return out;
}

/* 菜系偏好："想吃川菜""来点辣的" */
function parseCuisine(text, limit) {
  const hits = T.matchText(text);
  const scored = [];
  const seen = {};

  for (let i = 0; i < hits.length; i++) {
    const h = hits[i];
    let id = h.id;
    if (h.kind === 'category') id = h.id;
    if (seen[id]) continue;
    seen[id] = true;
    // 否定语境跳过（"不想吃火锅"）
    const idx = text.indexOf(h.word);
    if (idx > 0) {
      const pre = text.slice(Math.max(0, idx - 4), idx);
      if (/(不|别|不要|不想|讨厌)/.test(pre)) continue;
    }
    scored.push({ id: id, score: h.via === 'signature' ? 82 : 90, word: h.word });
    if (scored.length >= (limit || 3)) break;
  }
  return scored;
}

/**
 * 主入口
 * @param {string} text 用户输入的一句话
 * @param {object} profile 已有档案（可选）
 */
/**
 * 同义词归一：用户说的和品类树里的叫法经常差一个字
 * （泰菜/泰餐、日餐/日料、韩餐/韩料、西餐/西式）。
 * 与其把每个品类加一堆别名，不如在匹配前先把话改写成规范说法。
 */
const SYNONYMS = [
  [/泰菜|泰国料理/g, '泰餐'],
  [/日餐|日本菜|日式菜/g, '日料'],
  [/韩餐|韩国菜|朝鲜族菜/g, '韩料'],
  [/西餐|洋餐/g, '西式'],
  [/火锅店|火锅馆/g, '火锅'],
  [/烧烤店|烤串店/g, '烧烤'],
  [/快餐店|简餐店/g, '简餐'],
  [/面馆|粉店|米线店/g, '粉面'],
  [/海鲜饭|海鲜烩饭/g, '海鲜饭'],
  [/粤菜馆/g, '粤港'],
  [/川菜馆/g, '川菜'],
  [/湘菜馆/g, '湘菜'],
  [/东北菜馆/g, '东北']
];

function normalizeSynonyms(t) {
  let out = t;
  for (let i = 0; i < SYNONYMS.length; i++) out = out.replace(SYNONYMS[i][0], SYNONYMS[i][1]);
  return out;
}

function parse(text, profile) {
  const t = normalizeSynonyms(String(text || ''));
  const res = {
    hard: {},
    soft: { cuisine: [], mood: {}, avoidRecent: [] },
    budget: null,
    missing: [],
    confidence: 0.5,
    hits: []
  };

  if (!t.trim()) {
    res.missing.push('spice');
    res.confidence = 0;
    return res;
  }

  /* 1. 辣度 */
  let spiceMax = null;
  for (let i = 0; i < SPICE_RULES.length; i++) {
    if (SPICE_RULES[i].re.test(t)) { spiceMax = SPICE_RULES[i].v; break; }
  }
  if (spiceMax !== null) {
    res.hard.spiceMax = spiceMax;
    res.hits.push({ key: 'spiceMax', label: '辣度上限：' + T.spiceLabel(spiceMax) });
  }

  /* 2. 忌口 */
  const avoid = [];
  for (let i = 0; i < AVOID_RULES.length; i++) {
    if (AVOID_RULES[i].re.test(t) && avoid.indexOf(AVOID_RULES[i].v) === -1) {
      avoid.push(AVOID_RULES[i].v);
      res.hits.push({ key: 'avoid', label: '不吃' + T.ENUMS.contains[AVOID_RULES[i].v] });
    }
  }
  if (VEG_RE.test(t)) {
    ['pork', 'beef', 'lamb', 'poultry', 'seafood', 'shellfish', 'offal'].forEach(function (x) {
      if (avoid.indexOf(x) === -1) avoid.push(x);
    });
    res.hits.push({ key: 'avoid', label: '素食（不吃肉类）' });
  }
  if (avoid.length) res.hard.avoid = avoid;

  /* 3. 预算（仅统计） */
  const budget = parseBudget(t);
  if (budget) {
    res.budget = budget;
    res.hits.push({ key: 'budget', label: '人均 ≤ ¥' + budget + '（仅统计）' });
  }

  /* 4. 菜系（先剔掉"刚吃过X"那一段，否则会把"上周刚吃过火锅"读成"想吃火锅"） */
  const recentScope = recentSegment(t);
  let cuisineText = recentScope ? t.replace(recentScope, '') : t;
  // 忌口表达也不能当"想吃"（"对海鲜过敏" 不该变成"想吃打边炉"）
  for (let i = 0; i < AVOID_RULES.length; i++) {
    cuisineText = cuisineText.replace(new RegExp(AVOID_RULES[i].re.source, 'g'), '');
  }
  const cuisine = parseCuisine(cuisineText);
  if (cuisine.length) {
    res.soft.cuisine = cuisine;
    cuisine.forEach(function (c) {
      const leaf = T.getLeaf(c.id);
      const cat = T.getCategory(c.id);
      res.hits.push({ key: 'cuisine', label: '想吃：' + (leaf ? leaf.name : (cat ? cat.name : c.id)) });
    });
  }

  /* 5. 本局指令 */
  const mood = parseMood(t);
  const mk = Object.keys(mood);
  if (mk.length) {
    res.soft.mood = mood;
    mk.forEach(function (k) { res.hits.push({ key: 'mood', label: '要求：' + k }); });
  }

  /* 6. 近期重复 */
  const recent = parseRecent(t);
  if (recent.length) {
    res.soft.avoidRecent = recent;
    recent.forEach(function (id) {
      const cat = T.getCategory(id);
      res.hits.push({ key: 'recent', label: '刚吃过：' + (cat ? cat.name : id) + '（这次不推）' });
    });
  }

  /* 7. 缺失与置信度 */
  const vague = /^(都行|随便|无所谓|听你们|听你们的|你们定|你们决定|你定|都可以|都ok|没意见)[吧了啊呀的]*$/.test(t.trim());
  if (!res.hits.length && !vague) {
    res.missing.push('spice');
  }
  res.confidence = vague ? 0.2 : Math.min(0.95, 0.4 + res.hits.length * 0.15);
  res.vague = vague;

  return res;
}

module.exports = {
  parse: parse,
  parseBudget: parseBudget,
  parseNumber: parseNumber,
  parseMood: parseMood,
  parseRecent: parseRecent,
  parseCuisine: parseCuisine
};
