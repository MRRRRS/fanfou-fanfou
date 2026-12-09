/**
 * engine.js —— 群体用饭决策引擎 v2
 * ------------------------------------------------------------------
 * 设计立场（v2 的核心变化）：
 *
 *   「这个产品不是替大家猜吃什么，而是把大家说出来的东西统一起来。」
 *
 * 因此：
 *   1. 打分只用**用户明确表达过的东西**：
 *        档案里的菜系偏好 + 本句里的要求 + 用户说过的"上周刚吃过"
 *      不再使用 人均/时长/等位/人数/时段/氛围/餐次角色/饮食兼容 ——
 *      这些不是"他想吃什么"的证据，而是我们在替他猜。
 *   2. 预算只做统计展示（人均中位数、候选价格区间），不参与排序。
 *   3. 硬约束只保留两条：辣度上限（可调性计入）、忌口/过敏（可去除的不算）。
 *      素食不单列维度，直接表达成"不吃肉"（avoid 里列出即可）。
 *   4. 群体分仍是 G = α·min + (1−α)·mean（照顾多数 ↔ 谁也别委屈），
 *      但 min/mean 的对象只有"说出口的偏好"。
 *
 * 这里没有任何大模型。所有数字由代码算出，模型只负责把结论讲成人话。
 * ------------------------------------------------------------------
 */

const T = require('./taxonomy.js');

const DEFAULT_ALPHA = 0.6;

/* 偏好分：没填档案 = 中性；填了档案但没提这一类 = 不是我的菜 */
const PREF_NEUTRAL = 50;
const PREF_UNKNOWN = 30;

/* 能被"调"成他能吃的样子时，给偏好一个下限（鸳鸯锅、少辣、花生可去） */
const ACCOMMODATE_FLOOR = 55;

/* 用户明确说过"刚吃过"的惩罚 */
const RECENT_PENALTY = 30;

/* 本局明确指令的加减分 */
const MOOD_BONUS = 8;
const MOOD_PENALTY = 8;

/**
 * 两条显示用的判定线（都不影响排序，只影响"几个人"这个说明）：
 *   想吃 = 明确勾了这类，或分数很高
 *   接受 = 不反对（含"这顿随意"的中性分）
 * 分开显示，是因为一次饭局里通常只有 1-2 人主动想吃某一类，
 * 但 6 个人都能接受——只报"想吃"会显得没人想去，只报"接受"又看不出热情。
 */
const WANT_LINE = 80;
const SATISFIED_LINE = 60;

/* ==================================================================
 * 1. 输入归一化
 * ================================================================== */

/**
 * 素食/清真这类饮食限制，统一翻译成"不吃什么"。
 * 产品上不再单独判断"这家店支不支持素食"，因为那是猜测；
 * 用户说"我不吃肉"，就按不吃肉来处理包含关系。
 */
const DIET_TO_AVOID = {
  vegetarian_ok: ['pork', 'beef', 'lamb', 'poultry', 'seafood', 'shellfish', 'offal'],
  vegan_ok: ['pork', 'beef', 'lamb', 'poultry', 'seafood', 'shellfish', 'offal', 'egg', 'dairy'],
  halal_ok: ['pork']
};

function normalizePerson(p) {
  p = p || {};
  const hard = p.hard || {};
  const soft = p.soft || {};

  // 饮食限制 → 忌口清单
  let avoid = (hard.avoid || []).slice();
  (hard.diet || []).forEach(function (d) {
    const add = DIET_TO_AVOID[d] || [];
    add.forEach(function (x) { if (avoid.indexOf(x) === -1) avoid.push(x); });
  });

  return {
    uid: p.uid || ('u' + Math.random().toString(36).slice(2, 8)),
    name: p.name || '某人',
    hard: {
      spiceMax: typeof hard.spiceMax === 'number' ? hard.spiceMax : 5,
      avoid: avoid,
      budgetMax: typeof hard.budgetMax === 'number' ? hard.budgetMax : null  // 仅统计
    },
    soft: {
      cuisineNow: (soft.cuisineNow || []).slice(), // 本局勾选，主要权重
      cuisine: (soft.cuisine || []).slice(),   // 长期档案，参考权重
      mood: soft.mood || {},                    // 本局明确指令：{清淡:1} / {不要火锅:1}
      recent: (soft.recent || []).slice(),      // [{id, days}] 用户说过/记录过的近期聚餐
      avoidRecent: (soft.avoidRecent || []).slice(), // 本句明说"刚吃过 X"
      note: soft.note || ''
    }
  };
}

function normalizeContext(ctx) {
  ctx = ctx || {};
  return {
    partySize: ctx.partySize || 0,
    alpha: typeof ctx.alpha === 'number' ? ctx.alpha : DEFAULT_ALPHA
  };
}

/* ==================================================================
 * 2. 硬约束：只有两条
 * ================================================================== */

function checkHard(leaf, person) {
  const blockers = [];
  const h = person.hard;

  // 辣度：用"有效辣度"（可调性高的品类不会被一刀切）
  const eff = T.effectiveSpiceFor(leaf);
  if (eff > h.spiceMax) {
    blockers.push({
      type: 'spice',
      detail: '最低也只能做到' + T.spiceLabel(eff) + '，本人上限是' + T.spiceLabel(h.spiceMax)
    });
  }

  // 忌口/过敏：含且不可去除才淘汰；能去掉的不算阻塞
  for (let i = 0; i < h.avoid.length; i++) {
    const bad = h.avoid[i];
    if ((leaf.contains || []).indexOf(bad) === -1) continue;
    if ((leaf.removable || []).indexOf(bad) > -1) continue;
    blockers.push({
      type: 'avoid',
      detail: '含' + (T.ENUMS.contains[bad] || bad) + '，且无法去除'
    });
  }

  return { ok: blockers.length === 0, blockers: blockers };
}

function intersect(people, candidates) {
  const feasible = [];
  const excluded = [];

  for (let ci = 0; ci < candidates.length; ci++) {
    const leaf = candidates[ci];
    const perPerson = [];
    let ok = true;
    for (let pi = 0; pi < people.length; pi++) {
      const res = checkHard(leaf, people[pi]);
      if (!res.ok) {
        ok = false;
        perPerson.push({
          uid: people[pi].uid,
          name: people[pi].name,
          blockers: res.blockers
        });
      }
    }
    if (ok) feasible.push(leaf);
    else excluded.push({ leaf: leaf, blockedBy: perPerson });
  }

  return { feasible: feasible, excluded: excluded };
}

/* ==================================================================
 * 3. 打分：只说出口的偏好
 * ================================================================== */

function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

/**
 * 能不能被"调"成他能吃的样子。
 * 注意：这只影响"他有没有兴趣"的下限，不代表我们替他决定。
 */
/**
 * 品类偏好分。v3 的权重顺序：
 *   本局选的口味（主要）> 长期档案（参考）
 * 因为我想吃什么是会变的，档案例行参考，本局选择说话。
 * 辣度不参与这里——它已经作为集体上限在硬约束里解决了。
 */
const W_NOW = 0.7;      // 本局选择
const W_BASE = 0.3;     // 长期档案

function matchCuisine(leaf, list) {
  if (!list || !list.length) return -1;
  let best = -1;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (!c || typeof c.score !== 'number') continue;
    if (c.id === leaf.id || c.id === leaf.categoryId || c.id === leaf.region) {
      if (c.score > best) best = c.score;
    }
  }
  return best;
}

/**
 * 本局没勾和档案没勾不是一回事：
 *   档案没提过某类 → 30，长期来看这就是不是我的菜
 *   本局没勾某类   → 55，这顿没特别想吃，但不代表拒绝
 * 若把本局没勾也判 30，一次饭局只勾两类的人会让其余 17 类全不可选，
 * 结果就成了只有他勾的那两类值得考虑——不是统一决策，是被最窄的人绑架。
 */
const PREF_CASUAL = 55;

function prefScore(leaf, person) {
  const nowList = person.soft.cuisineNow || [];   // 本局勾的
  const baseList = person.soft.cuisine || [];     // 档案

  const sNow = matchCuisine(leaf, nowList);
  const sBase = matchCuisine(leaf, baseList);

  // 本局明确勾了：本局为主，档案为辅
  if (sNow >= 0) {
    return sBase >= 0 ? Math.round(W_NOW * sNow + W_BASE * sBase) : sNow;
  }

  // 本局没勾：档案能说话就用档案（打折），说不上话就这顿随意
  if (sBase >= 0) return Math.round(W_BASE * sBase + W_NOW * PREF_CASUAL);
  if (nowList.length) return PREF_CASUAL;
  if (baseList.length) return PREF_UNKNOWN;
  return PREF_NEUTRAL;
}

/** 本局明确指令的加减分（没说过就是 0） */
function moodAdjust(leaf, person) {
  const mood = person.soft.mood || {};
  const keys = Object.keys(mood);
  let adj = 0;

  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const w = mood[k] || 0;
    if (k === '清淡') {
      adj += ((leaf.flavor || []).indexOf('清淡') > -1 || leaf.spice === 0) ? MOOD_BONUS * w : -MOOD_PENALTY * w;
    } else if (k === '重口' || k === '辣') {
      adj += (leaf.spice >= 3) ? MOOD_BONUS * w : -MOOD_PENALTY * w;
    } else if (k === '不要火锅' || k === '不要辣') {
      const hit = (k === '不要火锅') ? (leaf.form === 'hotpot') : (leaf.spice >= 3);
      adj += hit ? -MOOD_PENALTY * 2 * w : 0;
    } else if (k === '想喝汤') {
      adj += (leaf.form === 'hotpot' || (leaf.name || '').indexOf('汤') > -1) ? MOOD_BONUS * w : 0;
    }
  }
  return adj;
}

/** 近期重复扣分（只针对"说过"或"记录过"的） */
function recentPenalty(leaf, person) {
  let penalty = 0;
  const list = (person.soft.recent || []).concat(
    (person.soft.avoidRecent || []).map(function (id) { return { id: id, days: 3 }; })
  );
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (r.id === leaf.id || r.id === leaf.categoryId || r.id === leaf.region) {
      const days = typeof r.days === 'number' ? r.days : 7;
      penalty += days <= 7 ? RECENT_PENALTY : RECENT_PENALTY / 2;
    }
  }
  return penalty;
}

/** 个人得分 = 说出口的偏好 + 说出口的指令 − 说过的近期重复 */
function personalScore(leaf, person) {
  const s = prefScore(leaf, person) + moodAdjust(leaf, person) - recentPenalty(leaf, person);
  return Math.round(clamp(s, 0, 100));
}

/* ==================================================================
 * 3.5 群体级约束：辣度有排他性，由最不能吃辣的人决定
 * ------------------------------------------------------------------
 * 辣度不能用"平均分"处理——两个人一个要重辣一个一点辣都不能吃，
 * 平均成"中辣"是两边都不满意。这类约束是**集体上限**：
 * 整顿饭的辣度天花板 = 所有人里最低的那条线。
 * 因此它不进打分，而是先于打分成立，谁都可以指着它说"这是李定的，不是我针对你"。
 * ================================================================== */

function groupConstraints(people) {
  let spiceMax = 5, decidedBy = null;
  const avoid = [];

  for (let i = 0; i < people.length; i++) {
    const p = people[i];
    if (p.hard.spiceMax < spiceMax) {
      spiceMax = p.hard.spiceMax;
      decidedBy = p.name;
    }
    for (let j = 0; j < p.hard.avoid.length; j++) {
      if (avoid.indexOf(p.hard.avoid[j]) === -1) avoid.push(p.hard.avoid[j]);
    }
  }

  return {
    spiceMax: spiceMax,
    spiceLabel: T.spiceLabel(spiceMax),
    spiceDecidedBy: decidedBy,
    avoid: avoid
  };
}

/* ==================================================================
 * 3.6 时间：取所有人都有空的交集
 * ------------------------------------------------------------------
 * 时间不是偏好，是可行性——两边都能到才算成局。
 * 没有交集时，退而给出"最多人有空"的那一个，并点名谁来不了。
 * ================================================================== */

function timeIntersection(slots, members) {
  const list = (slots || []).filter(function (s) { return s && String(s).trim(); });
  if (!list.length) return { hasSlot: false, common: [], best: null, note: '' };

  const avail = list.map(function () { return []; });

  for (let mi = 0; mi < members.length; mi++) {
    const m = members[mi];
    // 没勾选过 = 都行（不能因为没填就判他不能来）
    const picked = Array.isArray(m.available) && m.available.length ? m.available : null;
    for (let i = 0; i < list.length; i++) {
      if (!picked || picked.indexOf(i) > -1) avail[i].push(m.name);
    }
  }

  const common = [];
  let best = null;
  for (let i = 0; i < list.length; i++) {
    const n = avail[i].length;
    if (n === members.length) common.push(list[i]);
    if (!best || n > best.count) {
      best = {
        slot: list[i],
        count: n,
        missing: members.filter(function (m) { return avail[i].indexOf(m.name) === -1; })
          .map(function (m) { return m.name; })
      };
    }
  }

  return {
    hasSlot: true,
    common: common,
    best: best,
    note: common.length
      ? '所有人都有空：' + common.join('、')
      : '没有全员都空的时间，最接近的是「' + best.slot + '」（' + best.count + '/' + members.length + ' 人）'
  };
}

/* ==================================================================
 * 3.7 一级分类层面的可行性
 * ------------------------------------------------------------------
 * 用户看结果时，除了"就吃这个"，还需要知道"哪些大方向大家都 OK"。
 * 做法：每个人在某个一级分类下取自己**最满意的那个细分品类**的分，
 * 再对所有人取最小值——最小值仍达标，说明这个方向没人受委屈。
 * ================================================================== */

/**
 * 一级分类层面的"大家能不能接受"。
 *
 * 语义很关键：
 *   勾了 = 我这次想吃
 *   没勾 = 不表态（**不是**反对）
 *   被硬约束挡掉（辣度/忌口）= 客观吃不了
 *
 * 所以"可接受"= 没有任何人被挡掉；再按"有几个人想吃"排序，
 * 而不是拿分数阈值去卡——那会把所有没勾的类判成 30 分，全军覆没。
 */
function categoryFit(people) {
  const cats = T.allCategories();
  const out = [];

  for (let ci = 0; ci < cats.length; ci++) {
    const cat = cats[ci];
    const leaves = T.activeLeavesOf(cat.id);
    if (!leaves.length) continue;

    const blockedBy = [];   // 整类都吃不了的人
    const pickedBy = [];    // 这次勾了这类（或其下有品类）的人

    for (let pi = 0; pi < people.length; pi++) {
      const person = people[pi];

      // 该人在这个一级类下有没有任何一个细分能吃
      let canEat = false;
      for (let li = 0; li < leaves.length; li++) {
        if (checkHard(leaves[li], person).ok) { canEat = true; break; }
      }
      if (!canEat) { blockedBy.push(person.name); continue; }

      // 勾选：直接勾了大类，或者勾了这类下的细分，或勾了归属于这里的跨类目条目
      const lists = (person.soft.cuisineNow || []).concat(person.soft.cuisine || []);
      let picked = false;
      for (let k = 0; k < lists.length; k++) {
        const id = lists[k] && lists[k].id;
        if (!id) continue;
        if (id === cat.id) { picked = true; break; }
        const lf = T.getLeaf(id);
        if (lf && (lf.categoryId === cat.id || lf.region === cat.id)) { picked = true; break; }
        const cg = T.getCategory(id);
        if (cg && cg.id === cat.id) { picked = true; break; }
      }
      if (picked) pickedBy.push(person.name);
    }

    // 这一类里，对这群人最好的几个具体店型（二级），按群体分排序
    const scored = [];
    for (let li = 0; li < leaves.length; li++) {
      const leaf = leaves[li];
      const per = [];
      let allOk = true;
      for (let pi = 0; pi < people.length; pi++) {
        if (!checkHard(leaf, people[pi]).ok) { allOk = false; break; }
        per.push(personalScore(leaf, people[pi]));
      }
      if (!allOk) continue;
      const agg = aggregate(per, DEFAULT_ALPHA);
      scored.push({
        id: leaf.id,
        name: leaf.name,
        signature: (leaf.signature || []).slice(0, 3),
        score: agg.group,
        wanted: per.filter(function (v) { return v >= WANT_LINE; }).length
      });
    }
    scored.sort(function (a, b) { return b.score - a.score; });

    out.push({
      id: cat.id,
      name: cat.name,
      hint: cat.hint || '',
      leafCount: leaves.length,
      pickedBy: pickedBy,
      pickedCount: pickedBy.length,
      blockedBy: blockedBy,
      acceptable: blockedBy.length === 0,
      top: scored.slice(0, 12),
      moreCount: Math.max(0, scored.length - 3)
    });
  }

  out.sort(function (a, b) {
    if (a.acceptable !== b.acceptable) return a.acceptable ? -1 : 1;
    return b.pickedCount - a.pickedCount;
  });
  return out;
}

/**
 * 多样性挑选：三个推荐必须来自三个不同的一级分类。
 *
 * 为什么需要：打分是按"菜系"给的，同属粤港的潮汕牛肉/椰子鸡/粥底得分完全并列，
 * 纯按分数取前三会得到"同一个方向的三个变体"——对用户是零信息量。
 * 用户要选的是"今晚从哪个方向吃"，所以先在分类层面去重，再在类内取最优。
 *
 * @returns {{picks:Array, rest:Array}}
 */
/**
 * 三个推荐的挑选：MMR（最大边际相关性）
 *
 * 硬规则必须不同一级分类不够——寿喜锅、日式烧肉、刺身分属火锅/烧烤/日料，
 * 但菜系归属都是日料，去重后仍然是三个日料。
 *
 * MMR 的做法：每选出一个，后续候选都按和已选项的相似度扣分，
 * 越像扣得越多。不用硬性禁止，相似项自然沉下去；如果某个同类项确实强很多，
 * 它仍然值得选（这比一刀切更接近人的判断）。
 *
 * 相似度阶梯：同一个 > 同一个一级分类 > 同一个菜系归属 > 同一种形态
 * ================================================================== */

const SIM = { sameLeaf: 1.0, sameRegion: 0.85, sameCategory: 0.5, sameForm: 0.3 };
const MMR_LAMBDA = 0.35;   // 相似度对分数的最大扣减比例

function similarity(a, b) {
  if (a.id === b.id) return SIM.sameLeaf;
  let s = 0;
  if (a.categoryId === b.categoryId) s = Math.max(s, SIM.sameCategory);
  if (a.region === b.region) s = Math.max(s, SIM.sameRegion);
  if (a.form === b.form) s = Math.max(s, SIM.sameForm);
  return s;
}

function pickRecommendations(ranking, n, lambda, seed, earlyStop) {
  const peopleCount = ranking.length ? (ranking[0].perPerson || []).length : 1;
  const L = typeof lambda === 'number' ? lambda : MMR_LAMBDA;
  const pool = ranking.slice();
  const picks = [];
  // seed：已经选走的方向，只参与"像不像"的判断，不出现在结果里
  const context = (seed || []).slice();

  while (picks.length < n && pool.length) {
    let bestIdx = 0, bestAdj = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const cand = pool[i];
      let sim = 0;
      for (let k = 0; k < context.length + picks.length; k++) {
        const other = k < context.length ? context[k] : picks[k - context.length];
        sim = Math.max(sim, similarity(cand.leaf, other.leaf));
      }
      // 「多少人都想吃」优先于「够不够多样」：
      // 双人局里两个人都想要的火锅，永远该排在只有一个人想要的本帮菜前面。
      const wantBonus = (cand.wanted / (peopleCount || 1)) * 30;
      const adj = cand.scores.group + wantBonus - L * sim * 100;
      if (adj > bestAdj) { bestAdj = adj; bestIdx = i; }
    }
    // 第二个方向起，至少要 2 个人想要（两人局就是两个人都要），否则不硬凑
    if (earlyStop && picks.length >= 1 && pool[bestIdx].wanted < Math.min(2, peopleCount)) break;
    picks.push(pool.splice(bestIdx, 1)[0]);
  }

  // 每个推荐挂上同类还有，把重复信息折叠成一行
  picks.forEach(function (p) {
    const sib = pool.filter(function (r) { return similarity(r.leaf, p.leaf) >= SIM.sameRegion; })
      .slice(0, 3)
      .map(function (r) { return r.leaf.baseName || r.leaf.name; });
    p.sameCategory = sib;
  });

  return { picks: picks, rest: pool };
}

/* ==================================================================
 * 4. 群体聚合
 * ================================================================== */

function aggregate(scores, alpha) {
  if (!scores.length) return { group: 0, min: 0, mean: 0, max: 0 };
  let sum = 0, min = 101, max = -1;
  for (let i = 0; i < scores.length; i++) {
    sum += scores[i];
    if (scores[i] < min) min = scores[i];
    if (scores[i] > max) max = scores[i];
  }
  const mean = sum / scores.length;
  const a = typeof alpha === 'number' ? alpha : DEFAULT_ALPHA;
  return {
    group: Math.round((a * min + (1 - a) * mean) * 10) / 10,
    min: min,
    mean: Math.round(mean * 10) / 10,
    max: max
  };
}

/* ==================================================================
 * 5. 折中方案（不涉及预算，预算只做统计）
 * ================================================================== */

function buildCompromises(result, people, ctx) {
  const list = [];
  const ranking = result.ranking;

  // ① 可调性消解：本味辣，但能做不辣
  const adjustable = ranking.filter(function (r) {
    return r.leaf.spice >= 2 && r.leaf.spiceAdj >= 2;
  });
  if (adjustable.length) {
    const top = adjustable[0];
    list.push({
      type: 'adjustable',
      title: '口味可以分开做',
      detail: '「' + top.leaf.name + '」本味偏辣，但能做不辣/清汤版本' +
        (top.leaf.spice >= 4 ? '（鸳鸯锅）' : '') + '，两边的口味都能照顾到。',
      leafId: top.leaf.id
    });
  }

  // ② 层级泛化：可行的细分太少
  if (result.feasibleCount <= 3) {
    const groups = T.groupBy(result.ranking.map(function (r) { return r.leaf.id; }), 1);
    if (groups.length) {
      list.push({
        type: 'generalize',
        title: '满足条件的具体品类不多',
        detail: '只剩 ' + result.feasibleCount + ' 个具体品类能全员通过，' +
          '可以先定「' + groups[0].name + '」这个方向，具体店再挑。',
        candidates: groups.slice(0, 3).map(function (g) { return g.id; })
      });
    }
  }

  // ③ 时序轮换
  if (result.repeatWarning) {
    list.push({
      type: 'rotate',
      title: '该换口味了',
      detail: '最近 ' + result.repeatWarning.count + ' 次都在吃「' + result.repeatWarning.name +
        '」，这次建议换一类，下次再轮回来。'
    });
  }

  // ④ 前两名太接近 → 投票
  if (ranking.length >= 2 && (ranking[0].scores.group - ranking[1].scores.group) < 4) {
    list.push({
      type: 'vote',
      title: '前两名很接近',
      detail: '「' + ranking[0].leaf.name + '」' + ranking[0].scores.group + ' 分，「' +
        ranking[1].leaf.name + '」' + ranking[1].scores.group + ' 分，差不到 4 分，投票决定更服人。',
      candidates: [ranking[0].leaf.id, ranking[1].leaf.id]
    });
  }

  // ⑤ 分歧过大 → 分头
  if (ranking.length && ranking[0].scores.min < 45) {
    list.push({
      type: 'split',
      title: '分歧比较大',
      detail: '最低的个人分只有 ' + ranking[0].scores.min +
        '，说明有人确实不想要这个。可以拆成两组，或者让最不满意的那位提一个方案。'
    });
  }

  return list;
}

/* ==================================================================
 * 6. 主流程
 * ================================================================== */

function solve(input) {
  input = input || {};
  const people = (input.people || []).map(normalizePerson);
  const ctx = normalizeContext(input.context || {});
  if (!ctx.partySize) ctx.partySize = people.length;

  // 候选池：启用中的全部品类（不再按餐次角色/时段筛）
  const candidates = input.candidates || T.activeLeaves();

  // ① 群体级约束（辣度由最不能吃辣的人定）
  const gc = groupConstraints(people);

  // ② 硬约束求交
  const inter = intersect(people, candidates);

  // ③ 打分 + 聚合
  const ranking = [];
  for (let i = 0; i < inter.feasible.length; i++) {
    const leaf = inter.feasible[i];
    const per = people.map(function (p) {
      return { uid: p.uid, name: p.name, score: personalScore(leaf, p) };
    });
    const agg = aggregate(per.map(function (x) { return x.score; }), ctx.alpha);
    const satisfied = per.filter(function (x) { return x.score >= SATISFIED_LINE; }).length;
    const wanted = per.filter(function (x) { return x.score >= WANT_LINE; }).length;

    // 这家店是不是"本来就这么辣，只是能做不辣版"——需要大家让步
    const needsAdjust = leaf.spice > gc.spiceMax;

    ranking.push({
      leaf: leaf,
      scores: agg,
      perPerson: per,
      satisfied: satisfied,
      wanted: wanted,
      consensus: satisfied + '/' + people.length,
      needsAdjust: needsAdjust,
      adjustNote: needsAdjust
        ? '本味 ' + T.spiceLabel(leaf.spice) + '，需要点不辣/清汤版'
        : ''
    });
  }

  // 同分时：不需要大家让步的优先
  ranking.sort(function (a, b) {
    if (b.scores.group !== a.scores.group) return b.scores.group - a.scores.group;
    if (a.needsAdjust !== b.needsAdjust) return a.needsAdjust ? 1 : -1;
    return b.satisfied - a.satisfied;
  });

  // ③ 重复提醒
  let repeatWarning = null;
  const count = {};
  people.forEach(function (p) {
    (p.soft.recent || []).forEach(function (r) {
      if (r.days <= 30) count[r.id] = (count[r.id] || 0) + 1;
    });
  });
  Object.keys(count).forEach(function (id) {
    if (count[id] >= 3) {
      const leaf = T.getLeaf(id);
      const cat = T.getCategory(id);
      repeatWarning = { id: id, count: count[id], name: leaf ? leaf.name : (cat ? cat.name : id) };
    }
  });

  const diversified = pickRecommendations(ranking, 3, undefined, undefined, true);

  const result = {
    alpha: ctx.alpha,
    partySize: ctx.partySize,
    candidateCount: candidates.length,
    feasibleCount: inter.feasible.length,
    // 3 个方向（互不重复的一级分类）+ 4 个备选（按分数，可重复）
    ranking: ranking.slice(0, 7),
    picks: diversified.picks,
    // 备选也做轻度分散：λ 小一半，保证覆盖不同方向但不牺牲太多分数
    alternates: pickRecommendations(diversified.rest, 4, MMR_LAMBDA * 0.65, diversified.picks).picks,
    groupConstraint: gc,
    categoryFit: categoryFit(people),
    top: ranking[0] || null,
    excludedTop: inter.excluded.slice(0, 8).map(function (e) {
      return {
        leafId: e.leaf.id,
        leafName: e.leaf.name,
        blockedBy: e.blockedBy.map(function (b) {
          return { name: b.name, reasons: b.blockers.map(function (x) { return x.detail; }) };
        })
      };
    }),
    repeatWarning: repeatWarning,
    budgetStats: budgetStats(people, ranking[0] ? ranking[0].leaf : null)
  };

  result.compromises = buildCompromises(result, people, ctx);
  result.explanation = explain(result, people);
  return result;
}

/**
 * 预算统计：只给人看，不参与排序。
 * 产品定位是"统一个方向"，不是"替你算钱"。
 */
function budgetStats(people, topLeaf) {
  const vals = people.map(function (p) { return p.hard.budgetMax; })
    .filter(function (v) { return typeof v === 'number' && v > 0; });
  vals.sort(function (a, b) { return a - b; });

  const out = {
    note: '仅作参考，不参与推荐排序',
    count: vals.length,
    median: null,
    min: null,
    max: null,
    priceRange: null
  };
  if (vals.length) {
    out.min = vals[0];
    out.max = vals[vals.length - 1];
    const mid = Math.floor(vals.length / 2);
    out.median = vals.length % 2 ? vals[mid] : Math.round((vals[mid - 1] + vals[mid]) / 2);
  }
  if (topLeaf && topLeaf.price) out.priceRange = T.priceLabel(topLeaf.price);
  return out;
}

/* ==================================================================
 * 7. 人话
 * ================================================================== */

function explain(result, people) {
  const lines = [];

  if (!result.top) {
    lines.push('按现在说出来的条件，没有一类店能同时通过所有人的底线。');
    const first = result.excludedTop[0];
    if (first) {
      lines.push('比如「' + first.leafName + '」：' + first.blockedBy.map(function (b) {
        return b.name + b.reasons.join('、');
      }).join('；'));
    }
    return { headline: '没有全员通过的方向', lines: lines, blocked: result.excludedTop };
  }

  const top = result.top;
  const weakest = top.perPerson.slice().sort(function (a, b) { return a.score - b.score; })[0];
  const strongest = top.perPerson.slice().sort(function (a, b) { return b.score - a.score; })[0];

  lines.push('推荐「' + top.leaf.name + '」：' + (top.leaf.signature || []).slice(0, 3).join('、') + '。');
  lines.push(people.length + ' 个人里 ' + top.satisfied + ' 个给到 ' + SATISFIED_LINE + ' 分以上；' +
    '最高的是' + strongest.name + '（' + strongest.score + '），最低的是' + weakest.name + '（' + weakest.score + '）。');

  if (result.budgetStats.median) {
    lines.push('参考：大家说的人均中位数是 ¥' + result.budgetStats.median +
      '（' + result.budgetStats.min + '–' + result.budgetStats.max + '），这类店常见人均 ' +
      (result.budgetStats.priceRange || '—') + '。这只作参考，不影响上面的排序。');
  }

  return {
    headline: top.leaf.name,
    signature: top.leaf.signature || [],
    lines: lines,
    weakest: weakest,
    satisfied: top.satisfied,
    consensus: top.consensus
  };
}

module.exports = {
  DEFAULT_ALPHA: DEFAULT_ALPHA,
  PREF_NEUTRAL: PREF_NEUTRAL,
  PREF_UNKNOWN: PREF_UNKNOWN,
  SATISFIED_LINE: SATISFIED_LINE,
  DIET_TO_AVOID: DIET_TO_AVOID,

  normalizePerson: normalizePerson,
  normalizeContext: normalizeContext,
  checkHard: checkHard,
  intersect: intersect,
  prefScore: prefScore,
  moodAdjust: moodAdjust,
  recentPenalty: recentPenalty,
  personalScore: personalScore,
  aggregate: aggregate,
  budgetStats: budgetStats,
  groupConstraints: groupConstraints,
  timeIntersection: timeIntersection,
  categoryFit: categoryFit,
  buildCompromises: buildCompromises,
  explain: explain,
  solve: solve
};
