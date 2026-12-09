/* 饭否饭否 —— H5 演示（纯规则 + 纯算法，不依赖任何大模型） */
(function () {
  var T = window.TAX, E = window.ENGINE, P = window.PARSE;

  /* ============ 演示身份 ============ */
  var PERSONAS = [
    { uid: 'p_zhang', name: '张', tag: '重口', spice: 5, taste: ['chuanyu', 'hotpot', 'bbq'],
      profile: [['chuanyu', 95], ['hotpot', 90], ['bbq', 85], ['xiang', 75], ['dongbei', 70], ['yuegang', 55], ['japanese', 50]] },
    { uid: 'p_li', name: '李', tag: '完全不吃辣', spice: 0, taste: ['yuegang', 'japanese', 'jiangzhe'],
      profile: [['yuegang', 85], ['japanese', 85], ['jiangzhe', 75], ['seasia', 60], ['western', 55], ['hotpot', 55]] },
    { uid: 'p_wang', name: '王', tag: '爱清淡', spice: 1, taste: ['qingshi', 'jiangzhe', 'yuegang'],
      profile: [['qingshi', 90], ['jiangzhe', 85], ['yuegang', 80], ['japanese', 70], ['western', 65]] },
    { uid: 'p_zhao', name: '赵', tag: '火锅党', spice: 4, taste: ['hotpot', 'bbq', 'chuanyu'],
      profile: [['hotpot', 95], ['bbq', 90], ['chuanyu', 80], ['dongbei', 75], ['japanese', 60]] },
    { uid: 'p_chen', name: '陈', tag: '都行', spice: 3, taste: [],
      profile: [['jiangzhe', 88], ['yuegang', 75], ['hotpot', 65], ['japanese', 65], ['western', 60]] },
    { uid: 'p_liu', name: '刘', tag: '花生过敏', spice: 3, taste: ['japanese', 'seasia', 'jiangzhe'],
      profile: [['japanese', 85], ['seasia', 80], ['jiangzhe', 75], ['yuegang', 70], ['western', 65]], avoid: ['peanut'] }
  ];

  var CATS = [
    ['chuanyu', '川菜', '回锅肉 · 水煮鱼'], ['xiang', '湘菜', '剁椒鱼头 · 小炒肉'],
    ['gane', '赣鄂', '藜蒿炒腊肉 · 罐汤'], ['yuegang', '粤港', '虾饺 · 烧鹅 · 肠粉'],
    ['jiangzhe', '江浙沪', '红烧肉 · 西湖醋鱼'], ['jinglu', '京鲁豫晋', '烤鸭 · 京酱肉丝'],
    ['dongbei', '东北', '锅包肉 · 铁锅炖'], ['xibei', '西北新疆', '大盘鸡 · 羊肉串'],
    ['yungui', '云贵桂', '酸汤鱼 · 汽锅鸡'], ['min', '闽台琼', '佛跳墙 · 卤肉饭'],
    ['hui', '徽菜', '臭鳜鱼 · 毛豆腐'], ['hotpot', '火锅', '毛肚 · 椰子鸡'],
    ['bbq', '烧烤烤肉', '羊肉串 · 烤鱼'], ['japanese', '日料', '刺身 · 拉面'],
    ['korean', '韩料', '炸鸡 · 拌饭'], ['seasia', '东南亚', '冬阴功 · 河粉'],
    ['western', '西式', '意面 · 披萨'], ['jiancan', '粉面小吃', '螺蛳粉 · 肉夹馍'],
    ['qingshi', '轻食素食', '沙拉 · 素菜']
  ];
  function catName(id) {
    for (var i = 0; i < CATS.length; i++) if (CATS[i][0] === id) return CATS[i][1];
    return T.getCategory(id) ? T.getCategory(id).name : id;
  }

  function personaById(id) {
    for (var i = 0; i < PERSONAS.length; i++) if (PERSONAS[i].uid === id) return PERSONAS[i];
    return null;
  }
  function cuis(list) { return list.map(function (x) { return { id: x[0], score: x[1] }; }); }

  /* ============ 周边房间（固定菜系，只选时间） ============ */
  /* 周边局带坐标：发布时记录位置，展示时按 5km 过滤 */
  var ROOMS = [
    { id: 'r1', title: '周五晚潮汕牛肉锅', host: '阿泽', type: 'yuegang',
      topic: '想找不介意慢慢涮的人，边吃边聊', place: '潮汕牛肉火锅（南门店）',
      slots: ['周五 19:00', '周六 18:30'], lat: 30.2741, lng: 120.1551,
      max: 5, members: ['阿泽'] },
    { id: 'r2', title: '周六中午吃辣', host: '小林', type: 'chuanyu',
      topic: '论文赶完了，想吃点辣的庆祝', place: '川味家常菜（西区店）',
      slots: ['周六 12:00', '周日 12:00'], lat: 30.2680, lng: 120.1420,
      max: 4, members: ['小林', '阿树'] },
    { id: 'r3', title: '今晚烧烤', host: '大鹏', type: 'bbq',
      topic: '图书馆后街撸串，人多热闹', place: '后街烧烤大排档',
      slots: ['今晚 21:00'], lat: 30.2790, lng: 120.1620,
      max: 6, members: ['大鹏', '阿树', '小周'] },
    { id: 'r4', title: '日料拼桌', host: 'Mia', type: 'japanese',
      topic: '一个人吃寿司太尴尬，拼个桌', place: '一川寿司（东门店）',
      slots: ['周日 18:00', '周一 19:00'], lat: 30.2755, lng: 120.1700,
      max: 3, members: ['Mia'] }
  ];

  /* 可手动选择的地点（拿不到定位时用） */


  var NEARBY_RADIUS_KM = 5;

  /* ============ 状态 ============ */
  var S = {
    tab: 'mine', view: null, cur: null, curRoom: null, joinAs: 'p_zhang',
    me: { name: '我', avatar: '🍜', bio: '南门附近，什么都愿意试',
          profile: { spiceMax: 3, cuisine: [], avoid: [] } },
    meals: [], rooms: null, draft: null, tastePick: [], expanded: {}, dirOpen: {},
    // 当前位置：默认南门，用户可点「定位」换成真实坐标
    loc: null,          // 未定位；获取定位后才有值
    shared: null,
    modal: null,
    locating: false,
    online: false,      // 是否连上了共享服务端（正式版）
    uid: null           // 本机用户 ID
  };

  /* ---------- 共享存储 ---------- */
  var API = {
    get: function (p) {
      return fetch(p, { headers: { Accept: 'application/json' } }).then(function (r) { return r.json(); });
    },
    post: function (p, body) {
      return fetch(p, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {})
      }).then(function (r) { return r.json(); });
    },
    del: function (p) {
      return fetch(p, { method: 'DELETE' }).then(function (r) { return r.json(); });
    }
  };

  /** 拉单个局（加入之后拿最新成员） */
  /** 把服务端返回的局补齐本地字段：成员算分用的 person、以及已经算好的结果 */
  function hydrateMeal(d, prev) {
    var m = Object.assign({}, d);
    m.members = (m.members || []).map(function (mb) {
      var old = null;
      if (prev) {
        for (var k = 0; k < prev.members.length; k++) {
          if (prev.members[k].uid === mb.uid) { old = prev.members[k]; break; }
        }
      }
      mb.person = (old && old.person) ? old.person
        : personFrom(mb.uid, mb.name, mb.taste || [], mb.spiceMax, [], mb.avoid || []);
      return mb;
    });
    m.fromMe = prev ? prev.fromMe : (d.hostId === S.uid);
    m.fromRoom = prev ? prev.fromRoom : false;
    m.result = prev ? prev.result : null;

    var changed = prev && (prev.members.length !== m.members.length);
    if (changed) m.result = null;      // 成员变了，旧结果作废
    return { meal: m, changed: !!changed };
  }

  function syncMeal(id) {
    if (!S.online) return;
    API.get('/api/meals/' + id).then(function (d) {
      if (!d || !d.id) return;
      var i = -1;
      for (var k = 0; k < S.meals.length; k++) if (S.meals[k].id === d.id) i = k;
      var prev = i > -1 ? S.meals[i] : null;
      var h = hydrateMeal(d, prev);
      if (i > -1) S.meals[i] = h.meal; else S.meals.unshift(h.meal);

      /* 成员有变化且正停在结果页：自动重算，不要把人弹回上一页 */
      if (S.view === 'result' && S.cur === d.id) {
        if (h.changed || !h.meal.result) APP.solve(true);
      }
      save(); render();
    }, function () {});
  }

  /** 刷新周边房间列表（别的设备刚发布的局也能看到） */
  function syncRooms() {
    if (!S.online) return;
    API.get('/api/all').then(function (d) {
      if (!d) return;

      if (Array.isArray(d.rooms)) { S.rooms = d.rooms; normalizeRooms(); }

      /* 局只保留"我在里面"的，别人的局不该出现在「我的局」 */
      if (Array.isArray(d.meals)) {
        var keep = d.meals.filter(function (m) {
          return (m.members || []).some(function (mb) { return mb.uid === S.uid; });
        });
        S.meals = keep.map(function (m) {
          var prev = null;
          for (var k = 0; k < S.meals.length; k++) if (S.meals[k].id === m.id) { prev = S.meals[k]; break; }
          return hydrateMeal(m, prev).meal;
        });
      }

      save();
      if (!S.view) render();
    }, function () {});
  }

  function ensureUid() {
    if (S.uid) return S.uid;
    var v = null;
    try { v = localStorage.getItem('fanfou_uid'); } catch (e) {}
    if (!v) {
      v = 'u' + Math.random().toString(36).slice(2, 10);
      try { localStorage.setItem('fanfou_uid', v); } catch (e) {}
    }
    S.uid = v;
    return v;
  }

  function save() {
    try {
      localStorage.setItem('fanfou_v3', JSON.stringify({ meals: S.meals, me: S.me, rooms: S.rooms }));
    } catch (e) {}
  }
  /** 老数据的房间成员可能是字符串，统一成 {uid,name} */
  function normalizeRooms() {
    (S.rooms || []).forEach(function (r) {
      r.members = (r.members || []).map(function (m) {
        return (m && typeof m === 'object') ? m : { uid: 'seed_' + m, name: String(m) };
      });
    });
  }

  function load() {
    try {
      var raw = localStorage.getItem('fanfou_v3');
      if (!raw) { S.rooms = JSON.parse(JSON.stringify(ROOMS)); normalizeRooms(); return; }
      var d = JSON.parse(raw);
      if (d.meals) S.meals = d.meals;
      if (d.me) S.me = d.me;
      S.rooms = (d.rooms && d.rooms.length) ? d.rooms : JSON.parse(JSON.stringify(ROOMS));
      normalizeRooms();
    } catch (e) { S.rooms = JSON.parse(JSON.stringify(ROOMS)); normalizeRooms(); }
  }

  /** 删除类操作先确认；某些环境没有 confirm 时默认允许 */
  function askConfirm(msg) {
    try {
      if (typeof window !== 'undefined' && typeof window.confirm === 'function') return window.confirm(msg);
    } catch (e) {}
    return true;
  }

  function mealById(id) { for (var i = 0; i < S.meals.length; i++) if (S.meals[i].id === id) return S.meals[i]; return null; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function val(id, dft) { var el = document.getElementById(id); return (el && el.value) ? el.value : (dft || ''); }
  function valAll(cls) {
    var out = [], els = document.querySelectorAll('.' + cls);
    for (var i = 0; i < els.length; i++) if (els[i].value && els[i].value.trim()) out.push(els[i].value.trim());
    return out;
  }

  /* ============ 通用 ============ */
  function tabs() {
    var items = [['mine', '我的局', '🍚'], ['nearby', '周边', '🧭'], ['me', '我', '🙂']];
    return '<nav class="tabbar">' + items.map(function (it) {
      return '<button class="tab ' + (S.tab === it[0] && !S.view ? 'on' : '') +
        '" onclick="APP.go(\'' + it[0] + '\')"><span class="ico">' + it[2] + '</span>' + it[1] + '</button>';
    }).join('') + '</nav>';
  }
  function header(title, sub, backTo) {
    return '<header class="hd">' +
      (backTo !== undefined ? '<button class="back" onclick="APP.back(\'' + backTo + '\')">‹</button>' : '') +
      '<div><h1>' + esc(title) + '</h1>' + (sub ? '<p>' + sub + '</p>' : '') + '</div></header>';
  }
  function row(label, value, action) {
    return '<div class="lrow tap" onclick="' + action + '"><span>' + esc(label) + '</span>' +
      '<span class="lval">' + esc(value || '') + ' <i>›</i></span></div>';
  }

  /* ---------- 分享链接 ---------- */

  /**
   * 复制到剪贴板。文件里打开时 clipboard API 可能被拒，
   * 用 textarea + execCommand 兜底；两条都失败也把内容弹出来让用户手动复制。
   */
  function copyText(text, title) {
    var shown = function () { alert(title + '\n\n' + text); };

    var legacy = function () {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        document.body.appendChild(ta);
        ta.focus(); ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      } catch (e) {}
      shown();
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(shown, legacy);
    } else {
      legacy();
    }
  }

  /** 分享卡片要承载"完整结果"，不只是三个方向 */
  function buildResultPayload(m, r, when) {
    var pl = r.picks || r.ranking.slice(0, 3);
    var mark = function (s) { return s >= 80 ? 'y' : s >= 50 ? 'm' : 'n'; };

    var ti = (m.slots && m.slots.length) ? E.timeIntersection(m.slots, m.members) : null;

    return {
      t: m.title || '饭局',
      w: when || '',
      n: m.members.length,
      time: ti ? ti.note : '',
      spice: r.groupConstraint ? r.groupConstraint.spiceLabel : '',
      picks: pl.map(function (p) {
        return {
          n: p.leaf.name,
          s: (p.leaf.signature || []).slice(0, 3),
          w: p.wanted || 0,
          ps: (p.perPerson || []).map(function (x) { return { n: x.name, m: mark(x.score) }; })
        };
      }),
      cats: (r.categoryFit || []).filter(function (c) {
        return c.acceptable && c.pickedCount > 0;
      }).slice(0, 8).map(function (c) {
        return {
          n: c.name,
          c: c.pickedCount,
          s: (c.top || []).slice(0, 3).map(function (t) { return t.name; })
        };
      })
    };
  }

  function buildShareLink(m, r, when) {
    var pl = r.picks || r.ranking.slice(0, 3);
    var payload = {
      t: m.title || '饭局',
      w: when || '',
      n: m.members.length,
      p: pl.map(function (p) {
        return { n: p.leaf.name, s: (p.leaf.signature || []).slice(0, 3), w: p.wanted || 0 };
      })
    };
    var base = '';
    try { base = String(location.href).split('#')[0]; } catch (e) {}
    return base + '#r=' + encodeURIComponent(JSON.stringify(payload));
  }

  function parseShareHash() {
    var h = '';
    try { h = String(location.hash || ''); } catch (e) { return null; }
    if (h.indexOf('#r=') !== 0) return null;
    try { return JSON.parse(decodeURIComponent(h.slice(3))); } catch (e) { return null; }
  }

  function viewSharedCard(d) {
    if (!d) return '';
    // 兼容旧链接：老格式用 p，新格式用 picks
    var picks = d.picks || (d.p || []).map(function (p) {
      return { n: p.n, s: p.s || [], w: p.w || 0, ps: [] };
    });

    var markChar = { y: '✓', m: '·', n: '✕' };

    var h = '<div class="shared-page">' +
      '<div class="shared-brand">饭否饭否</div>' +
      '<div class="shared-title">' + esc(d.t || '饭局') + '</div>' +
      '<div class="shared-when">' + esc(d.w || '') + (d.n ? ' · ' + d.n + ' 人' : '') + '</div>';

    /* 规则信息：辣度、时间 */
    if (d.spice || d.time) {
      h += '<div class="shared-rules">' +
        (d.spice ? '<div>辣度上限：' + esc(d.spice) + '</div>' : '') +
        (d.time ? '<div>' + esc(d.time) + '</div>' : '') +
        '</div>';
    }

    /* 三个方向 */
    h += '<div class="shared-sec">今晚' + (picks.length >= 2 ? '的方向' : '方向') + '</div>';
    h += '<div class="shared-list">' + picks.map(function (p, i) {
      return '<div class="shared-item"><span class="si-rank">' + (i + 1) + '</span>' +
        '<div class="si-main"><b>' + esc(p.n) + '</b>' +
        '<i>' + esc((p.s || []).join(' · ')) + '</i>' +
        ((p.ps && p.ps.length)
          ? '<div class="si-marks">' + p.ps.map(function (x) {
              return '<span class="si-m si-' + x.m + '">' + esc(x.n) + ' ' +
                (markChar[x.m] || '') + '</span>';
            }).join('') + '</div>'
          : '') +
        '</div>' +
        '<em>' + (p.w || 0) + ' 人想吃</em></div>';
    }).join('') + '</div>';

    /* 所有能接受的方向 + 二级 */
    if (d.cats && d.cats.length) {
      h += '<div class="shared-sec">其他推荐方向</div><div class="shared-cats">' +
        d.cats.map(function (c) {
          return '<div class="shared-cat"><div class="sc-head"><b>' + esc(c.n) + '</b>' +
            '<span>' + (c.c || 0) + ' 人想吃</span></div>' +
            '<div class="sc-subs">' + (c.s || []).map(function (x) {
              return '<i>' + esc(x) + '</i>';
            }).join('') + '</div></div>';
        }).join('') + '</div>';
    }

    h += '<button class="primary" onclick="APP.leaveShared()">我也要发起一个</button></div>' + tabs();
    return h;
  }

  /* ---------- 距离 ---------- */
  /**
   * 真实定位之后，把演示房间整体平移到你附近（保持相对远近）。
   * 否则演示数据固定在杭州某校区的坐标上，你一在上海定位，所有房间都 >5km，列表直接空掉。
   */
  function adaptRooms() {
    var base = { lat: 30.2741, lng: 120.1551 };
    (S.rooms || []).forEach(function (r) {
      if (typeof r.lat !== 'number') return;
      if (typeof r._lat0 !== 'number') { r._lat0 = r.lat; r._lng0 = r.lng; }
      r.lat = S.loc.lat + (r._lat0 - base.lat);
      r.lng = S.loc.lng + (r._lng0 - base.lng);
    });
  }

  function haversine(aLat, aLng, bLat, bLng) {
    var R = 6371, rad = Math.PI / 180;
    var dLat = (bLat - aLat) * rad, dLng = (bLng - aLng) * rad;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function distKm(r) {
    if (!S.loc || !r || typeof r.lat !== 'number') return null;
    return haversine(S.loc.lat, S.loc.lng, r.lat, r.lng);
  }
  function distText(d) {
    if (d === null) return '';
    return d < 1 ? Math.round(d * 1000) + 'm' : d.toFixed(1) + 'km';
  }

  /* ---------- 两级菜系选择器 ----------
   * 一级：菜系（川菜、粤港…）；点「展开」才出现二级（川渝火锅、肠粉…）
   * 选中一级 = 我都行；选中二级 = 我更具体地想吃这个（分更高）
   */
  function hasTaste(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return true;
    return false;
  }
  function addTaste(list, id, score) {
    if (hasTaste(list, id)) return;
    // 选二级时，去掉同类的"一级泛选"，避免同一类里出现两个分
    var leaf = T.getLeaf(id);
    if (leaf) {
      for (var i = list.length - 1; i >= 0; i--) {
        if (list[i].id === leaf.categoryId) list.splice(i, 1);
      }
    }
    list.push({ id: id, score: score });
  }
  function delTaste(list, id) {
    for (var i = list.length - 1; i >= 0; i--) if (list[i].id === id) list.splice(i, 1);
  }
  function idLabel(id) {
    var lf = T.getLeaf(id);
    if (lf) return lf.name;
    var cg = T.getCategory(id);
    return cg ? cg.name : id;
  }

  /** 单选菜系（周边局：发起人直接指定一个） */
  function singleCatChips(selectedId) {
    return '<div class="chips wide">' + CATS.map(function (c) {
      return '<button class="chip ' + (selectedId === c[0] ? 'on' : '') +
        '" onclick="APP.setFixedType(\'' + c[0] + '\', this)">' + c[1] + '</button>';
    }).join('') + '</div>';
  }

  function tastePicker(list, handler, opts) {
    opts = opts || {};
    var h = '';
    CATS.forEach(function (c) {
      var catId = c[0];
      var catOn = hasTaste(list, catId);
      var subOn = T.activeLeavesOf(catId).filter(function (l) { return hasTaste(list, l.id); });
      var on = catOn || subOn.length > 0;
      var open = !!S.expanded[catId];
      var count = subOn.length ? ' <i>' + subOn.length + '</i>' : '';

      h += '<div class="catgroup">' +
        '<div class="catrow">' +
        '<button class="chip ' + (on ? 'on' : '') + '" onclick="APP.' + handler + "('" + catId + "', this)\">" +
        c[1] + count + '</button>' +
        '<button class="expand" onclick="APP.toggleExpand(\'' + catId + '\')" title="展开二级分类">' +
        (open ? '收起' : '展开 ›') + '</button></div>';

      if (open) {
        var leaves = T.activeLeavesOf(catId);
        h += '<div class="chips sub">' + leaves.map(function (l) {
          return '<button class="chip mini-chip ' + (hasTaste(list, l.id) ? 'on' : '') +
            '" onclick="APP.' + handler + "('" + l.id + "', this)\">" + esc(l.baseName) + '</button>';
        }).join('') + '</div>';
      }
      h += '</div>';
    });
    return h;
  }

  /* ============ 1. 我的局 ============ */
  /** 可左滑的卡片：左滑露出操作，轻点执行 tap 动作 */
  function swipeCard(cardId, openClass, tapKind, tapTarget, actions, content) {
    return '<div class="swipe-wrap">' +
      '<div class="swipe-actions">' + actions + '</div>' +
      '<div class="swipe-card" id="' + cardId + '"' +
      ' data-open="' + openClass + '" data-tap="' + tapKind + '" data-target="' + tapTarget + '"' +
      ' ontouchstart="APP.swStart(event)" ontouchend="APP.swEnd(event,\'' + cardId + '\')"' +
      ' onmousedown="APP.swStart(event)" onmouseup="APP.swEnd(event,\'' + cardId + '\')">' +
      content + '</div></div>';
  }

  function viewMine() {
    /* 只显示「我在里面」的局：服务端是所有用户的数据，不能全列出来 */
    var isMine = function (m) {
      if (!S.online) return true;
      return (m.members || []).some(function (mb) { return mb.uid === S.uid; });
    };
    var mine = S.meals.filter(isMine);
    var live = mine.filter(function (m) { return m.status !== 'done'; });
    var done = mine.filter(function (m) { return m.status === 'done'; });

    var body = header('我的局', '我发起的 · 我参加的');

    body += '<div class="dual">' +
      '<button class="duo" onclick="APP.createPrivate()"><b>＋ 私人饭局</b><span>发给好友，一起挑</span></button>' +
      '<button class="duo alt" onclick="APP.createPublic()"><b>＋ 周边饭局</b><span>公开招募陌生人</span></button>' +
      '</div>';
    if (!S.online) body += '<button class="ghost" onclick="APP.loadDemo()">一键载入演示：6 人宿舍局</button>';

    body += '<h2 class="sec">进行中' + (live.length ? ' (' + live.length + ')' : '') + '</h2>';
    if (!live.length) body += '<div class="empty">还没有进行中的饭局<br><span class="tiny">发起一个，或去「周边」看看别人的局</span></div>';
    live.forEach(function (m) {
      var acts = '<button class="sw-quit" onclick="APP.quitMeal(\'' + m.id + '\')">退出</button>' +
                 '<button class="sw-done" onclick="APP.finishMeal(\'' + m.id + '\')">完结</button>';
      var c = '<div class="row between"><b>' + esc(m.title || '未命名饭局') + '</b>' +
        '<span class="pill' + (m.members.length >= m.max ? ' ok' : '') + '">' +
        m.members.length + '/' + m.max + '</span></div>' +
        '<div class="meta">' + (m.slots && m.slots.length ? esc(m.slots.join(' / ')) : '时间待定') +
        (m.area ? ' · ' + esc(m.area) : '') + '</div>' +
        (m.fixedType ? '<div class="meta">周边局 · 指定 ' + esc(catName(m.fixedType)) + '</div>' : '');
      body += swipeCard('sc_' + m.id, 'open', 'meal', m.id, acts, c);
    });

    /* 我发起或参加过的周边局 */
    var myRooms = (S.rooms || []).filter(function (r) {
      return (r.members || []).some(function (mb) {
        return mb.uid === S.uid || mb.name === S.me.name;
      });
    });
    if (myRooms.length) {
      body += '<h2 class="sec">周边局</h2>';
      myRooms.forEach(function (r) {
        var hosted = (r.hostId === S.uid) || (r.host === S.me.name);
        var d = distKm(r);

        /* 发起人可以全局删除这个局；参加者只能自己退出 */
        var acts = hosted
          ? '<button class="sw-quit" onclick="APP.deleteRoom(\'' + r.id + '\')">删除</button>'
          : '<button class="sw-quit" onclick="APP.leaveRoom(\'' + r.id + '\')">退出</button>';

        var c = '<div class="row between"><b>' + esc(r.title || '周边饭局') + '</b>' +
          '<span class="pill' + (hosted ? ' ok' : '') + '">' + (hosted ? '我发起' : '我参加') + '</span></div>' +
          '<div class="meta">' + esc(r.place || '') + (d !== null ? ' · ' + distText(d) : '') + '</div>' +
          '<div class="meta">' + esc(catName(r.type)) + ' · ' + esc((r.slots || []).join(' / ')) +
          ' · ' + r.members.length + '/' + r.max + ' 人</div>';

        body += swipeCard('sr_' + r.id, 'open-one', 'room', r.id, acts, c);
      });
    }

    if (done.length) {
      body += '<h2 class="sec">历史</h2>';
      done.forEach(function (m) {
        var acts = '<button class="sw-quit" onclick="APP.deleteMeal(\'' + m.id + '\')">删除</button>';
        var c = '<div class="row between"><b>' + esc(m.title || '饭局') + '</b>' +
          '<span class="pill ok">已定</span></div>' +
          '<div class="meta">' + esc(m.decided || '') + '</div>';
        body += swipeCard('sh_' + m.id, 'open-one', 'meal', m.id, acts, c);
      });
    }
    return body + tabs();
  }

  /* ============ 2A. 发起私人饭局 ============ */
  function viewCreatePrivate() {
    var d = S.draft || {};
    var body = header('发起私人饭局', '只发给好友，一起挑', 'mine');

    body += '<div class="field"><label>主题（可不填）</label><div class="chips" id="tpl">' +
      ['每周一聚', '生日饭', '加班回血', '考前放松', '新店打卡'].map(function (t) {
        return '<button class="chip" onclick="APP.toggleTpl(this)">' + t + '</button>';
      }).join('') + '</div>' +
      '<input id="title" placeholder="可不填，比如「老张生日」"></div>';

    body += '<div class="field"><label>可以的时间（可填多个，也可不填）</label>' +
      '<div id="slots">' +
      (d.slots && d.slots.length ? d.slots : ['']).map(function (v) {
        return '<div class="slot-row"><input class="slot" placeholder="可不填，例如 周五 18:30" value="' +
          esc(v) + '"></div>';
      }).join('') +
      '</div>' +
      '<button class="mini-btn" onclick="APP.addSlot()">＋ 再加一个时间</button></div>';

    body += '<div class="field"><label>范围（可不填）</label>' +
      '<input id="area" placeholder="可不填，例如 南门 1.5km 内" value="' + esc(d.area || '') + '"></div>';

    body += '<div class="field"><label>人数上限</label>' +
      '<input id="max" type="number" value="' + (d.max || 6) + '" min="2" max="12"></div>';

    body += '<button class="primary big" onclick="APP.toTaste()">下一步：选这次想吃什么 →</button>';
    return body + tabs();
  }

  /* ============ 2B. 发起人先选本局口味 ============ */
  function viewCreateTaste() {
    var d = S.draft || {};
    var picked = S.tastePick || [];
    var body = header('这次想吃什么', '选你想吃的，可多选', 'createP');


    body += '<h2 class="sec">菜系：点大类选，点「展开」选具体</h2>' + tastePicker(picked, 'toggleTaste');
    body += '<div class="field"><label>也可以直接打字，系统会归到对应分类</label>' +
      '<input id="tasteText" placeholder="例如：潮汕牛肉火锅、肠粉、想吃酸菜鱼">' +
      '<button class="text-btn" onclick="APP.applyTasteText()">识别并加入</button></div>';

    body += '<h2 class="sec">你能吃多辣</h2><div class="chips">' +
      [['完全不辣', 0], ['微辣', 1], ['小辣', 2], ['中辣', 3], ['很辣', 4]].map(function (x) {
        return '<button class="chip ' + (d.spice === x[1] ? 'on' : '') +
          '" onclick="APP.setDraftSpice(' + x[1] + ')">' + x[0] + '</button>';
      }).join('') + '</div>';
    body += '<div class="hint">辣度不进打分，只做排他：整桌的辣度上限由最不能吃辣的人决定。</div>';

    body += '<button class="primary big" onclick="APP.publishPrivate()">发布，生成邀请 →</button>';
    return body + tabs();
  }

  /* ============ 2C. 发起周边饭局 ============ */
  function viewCreatePublic() {
    var d = S.draft || {};
    var body = header('发起周边饭局', '附近的陌生人可以申请加入', 'mine');

    body += '<div class="card note">周边局餐厅由你指定。</div>';

    body += '<div class="field"><label>主题 <span class="req">必填</span></label>' +
      '<input id="title" placeholder="例如：周五晚一起吃潮汕牛肉锅" value="' + esc(d.title || '') + '"></div>';

    body += '<div class="field"><label>说明 <span class="req">必填</span></label>' +
      '<input id="topic" placeholder="例如：想找不介意慢慢涮的人，边吃边聊" value="' + esc(d.topic || '') + '"></div>';

    body += '<div class="field"><label>餐厅名称 <span class="req">必填</span></label>' +
      '<input id="place" placeholder="例如：潮汕牛肉火锅（南门店）" value="' + esc(d.place || '') + '"></div>';

    body += '<div class="field"><label>时间 <span class="req">必填</span></label><div id="slots">' +
      (d.slots && d.slots.length ? d.slots : ['']).map(function (v) {
        return '<div class="slot-row"><input class="slot" placeholder="例如 周五 19:00" value="' +
          esc(v) + '"></div>';
      }).join('') + '</div>' +
      '<button class="mini-btn" onclick="APP.addSlot()">＋ 再加一个时间</button></div>';

    body += '<h2 class="sec">菜系（选一个）</h2>' + singleCatChips(d.fixedType);

    body += '<div class="field"><label>人数上限</label>' +
      '<input id="max" type="number" value="' + (d.max || 4) + '" min="2" max="12"></div>';

    body += '<h2 class="sec">位置</h2>' + locBar();

    body += '<button class="primary big" onclick="APP.publishPublic()">发布到周边 →</button>';
    return body + tabs();
  }

  /** 位置条：显示当前定位，可手动换或调起真实定位 */
  function locBar() {
    var located = !!(S.loc && S.loc.lat);
    return '<div class="card"><div class="row between">' +
      '<b>' + (located ? '当前位置：' + esc(S.loc.name) : '还没获取位置') + '</b>' +
      '<button class="mini-btn" onclick="APP.locate()">' +
      (S.locating ? '定位中…' : '获取定位') + '</button></div>' +
      (located && S.loc.source
        ? '<div class="hint">来源：' + (S.loc.source === 'ip' ? '网络位置（精度较低）' : '设备定位') + '</div>'
        : '') +
      '<div class="hint">周边局只推送给 ' + NEARBY_RADIUS_KM + 'km 内的人。</div></div>';
  }

  /* ============ 3. 私人局详情 ============ */
  function viewMeal() {
    var m = mealById(S.cur);
    if (!m) return viewMine();

    var sub = [];
    if (m.slots && m.slots.length) sub.push(m.slots.join(' / '));
    if (m.area) sub.push(m.area);
    var body = header(m.title || '饭局', sub.length ? esc(sub.join(' · ')) : '时间与地点待定', 'mine');

    body += '<div class="meter"><div class="bar" style="width:' +
      Math.round(m.members.length / m.max * 100) + '%"></div></div>' +
      '<div class="meta center">' + m.members.length + ' / ' + m.max + ' 人已加入</div>';

    /* 正式版：把邀请链接发给朋友，他们点开就能加入 */
    if (S.online) {
      body += '<button class="ghost invite-btn" onclick="APP.copyInvite(\'' + m.id + '\')">' +
        '复制邀请链接，发给朋友</button>';
    }

    if (m.members.length) {
      if (m.slots && m.slots.length) {
        var ti = E.timeIntersection(m.slots, m.members);
        body += '<div class="card note">' + esc(ti.note) + '</div>';
      }
    }

    body += '<h2 class="sec">大家说的</h2>';
    m.members.forEach(function (mb) {
      var tasteNames = (mb.taste && mb.taste.length)
        ? mb.taste.map(function (x) { return idLabel(x.id); }).join('、') : '（没选菜系，按档案算）';
      body += '<div class="member"><div class="row between"><b>' + esc(mb.name) + '</b>' +
        (mb.role === 'host' ? '<span class="pill">发起人</span>' : '') + '</div>' +
        '<span class="mb-text">' + esc(tasteNames) + '</span>' +
        '<div class="mb-chips"><span class="mini">辣度：' + esc(T.spiceLabel(mb.spiceMax)) + '</span>' +
        (mb.available && mb.available.length ? '<span class="mini">可选 ' + mb.available.length + ' 个时间</span>' : '') +
        '</div></div>';
    });

    /* 我已经在局里了，就不再给"加入"表单（发起人建完局会立刻看到自己的局） */
    var meUid = S.online ? S.uid : 'me';
    var meJoined = m.members.some(function (x) { return x.uid === meUid; });

    if (meJoined && S.online) {
      body += '<div class="card note">你已经在这个局里，把这个链接发给朋友，他们点开就能加入。</div>';
    } else if (m.members.length < m.max) {
      body += joinForm(m);
    }
    if (m.members.length) {
      body += '<button class="accent big" onclick="APP.solve()">' +
        (m.members.length >= m.max ? '满员，出结果 →' : '先看看结果（' + m.members.length + ' 人）→') + '</button>';
    }
    return body + tabs();
  }

  /** 加入表单：先口味，再时间 */
  function joinForm(m) {
    var picked = S.tastePick || [];
    var h = '<h2 class="sec">你要加入：先说说这次想吃什么</h2>';

    if (!S.online) h += '<select id="who" onchange="APP.setJoinAs(this.value)" class="sel">' +
      PERSONAS.map(function (p) {
        var joined = m.members.some(function (x) { return x.uid === p.uid; });
        return '<option value="' + p.uid + '"' + (p.uid === S.joinAs ? ' selected' : '') + '>' +
          p.name + '（' + p.tag + '）' + (joined ? ' — 已加入' : '') + '</option>';
      }).join('') + '</select><div class="hint">演示用：一台设备可以扮演不同的人</div>';

    h += '<h2 class="sec">这次想吃什么：点大类选，点「展开」选具体</h2>' + tastePicker(picked, 'toggleTaste');
    h += '<div class="field"><label>也可以直接打字</label>' +
      '<input id="tasteText" placeholder="例如：潮汕牛肉火锅、肠粉">' +
      '<button class="text-btn" onclick="APP.applyTasteText()">识别并加入</button></div>';

    h += '<div class="field"><label>或者直接说一句</label>' +
      '<textarea id="say" rows="2" placeholder="例：想吃点辣的，人均别超 80，上周刚吃过火锅" oninput="APP.preview()"></textarea>' +
      '</div><div id="preview" class="preview"></div>';

    if (m.slots && m.slots.length) {
      h += '<h2 class="sec">你哪个时间有空（可多选，不选表示都行）</h2><div class="card list">' +
        m.slots.map(function (s, i) {
          return '<label class="checkrow"><input type="checkbox" class="avail" value="' + i + '">' +
            '<span>' + esc(s) + '</span></label>';
        }).join('') + '</div>';
    }

    h += '<button class="primary" onclick="APP.join()">确认加入</button>';
    return h;
  }

  /* ============ 4. 结果（不显示分数） ============ */
  function viewResult() {
    var m = mealById(S.cur);
    if (!m || !m.result) return viewMeal();
    var r = m.result;

    var body = header('今晚吃什么',
      m.members.length + ' 人 · 辣度上限 ' + r.groupConstraint.spiceLabel, 'meal');

    if (!r.top) {
      body += '<div class="card warn"><b>没有全员通过的方向</b></div>';
      return body + tabs();
    }

    /* 三个方向 */
    var pickList = r.picks || r.ranking.slice(0, 3);
    var CN = ['', '一', '两', '三'];
    body += '<h2 class="sec">' +
      (pickList.length >= 2 ? '今晚' + CN[pickList.length] + '个方向' : '今晚的方向') + '</h2>';
    pickList.forEach(function (x, i) {
      body += '<div class="card pick' + (i === 0 ? ' first' : '') + '">' +
        '<div class="pick-rank">' + (i + 1) + '</div>' +
        '<div class="pick-main">' +
        '<div class="pick-name">' + esc(x.leaf.name) + '</div>' +
        '<div class="pick-sig">' + esc((x.leaf.signature || []).slice(0, 3).join(' · ')) + '</div>' +
        '<div class="pick-meta">' + x.wanted + ' 人想吃' +
        (x.needsAdjust ? ' · 需点不辣版' : '') + '</div>' +
        (x.sameCategory && x.sameCategory.length
          ? '<div class="same-cat">同类还有 ' + esc(x.sameCategory.join('、')) + '</div>' : '') +
        '<div class="avatars">' + x.perPerson.map(function (p) {
          return '<div class="av ' + (p.score >= 80 ? 'good' : p.score >= 50 ? 'mid' : 'bad') + '">' +
            '<span>' + esc(p.name) + '</span><b>' + (p.score >= 80 ? '✓' : p.score >= 50 ? '·' : '✕') + '</b></div>';
        }).join('') + '</div></div></div>';
    });

    /* 时间 */
    if (m.slots && m.slots.length) {
      var ti = E.timeIntersection(m.slots, m.members);
      body += '<div class="mini-meta">' + esc(ti.note) + '</div>';
    }

    /* 其他推荐方向：一级 + 二级（可展开）
     * 规则：全员可接受的方向若超过 4 个，就只放这 4 个；
     *      不足 4 个，用其他方向补齐到 4 个。 */
    if (r.categoryFit && r.categoryFit.length) {
      var allOk = r.categoryFit.filter(function (c) {
        return c.acceptable && c.pickedCount > 0;
      });
      var others = r.categoryFit.filter(function (c) {
        return !(c.acceptable && c.pickedCount > 0);
      });
      var okCats = allOk.slice(0, 4);
      if (okCats.length < 4) okCats = okCats.concat(others.slice(0, 4 - okCats.length));

      if (okCats.length) {
        body += '<h2 class="sec">其他推荐方向</h2><div class="card dir-card">';
        okCats.forEach(function (c) {
          var open = !!S.dirOpen[c.id];
          var list = c.top || [];
          var show = open ? list : list.slice(0, 3);
          body += '<div class="dir">' +
            '<div class="dir-head"><b>' + esc(c.name) + '</b>' +
            '<span>' + c.pickedCount + ' 人想吃</span></div>' +
            '<div class="dir-subs">' + show.map(function (t) {
              return '<span class="sub-item"><b>' + esc(t.name) + '</b>' +
                '<i>' + esc(t.signature.slice(0, 2).join('·')) + '</i></span>';
            }).join('') +
            (list.length > 3
              ? '<button class="sub-more" onclick="APP.toggleDir(\'' + c.id + '\')">' +
                (open ? '收起' : '还有 ' + (list.length - 3) + ' 种') + '</button>'
              : '') +
            '</div></div>';
        });
        body += '</div>';
      }
    }

    body += '<button class="primary big" onclick="APP.shareResult()">分享结果卡片</button>';
    return body + tabs();
  }

  /* ============ 6. 周边 ============ */
  function viewNearby() {
    var rooms = (S.rooms || []).map(function (r) {
      return { r: r, d: distKm(r) };
    }).filter(function (x) {
      return x.d === null || x.d <= NEARBY_RADIUS_KM;   // 只推送半径内的
    });
    rooms.sort(function (a, b) {
      return (a.d === null ? 999 : a.d) - (b.d === null ? 999 : b.d);
    });

    var body = header('周边', '5km 内的陌生人局 · ' + rooms.length + ' 个');
    body += locBar();
    body += '<div class="card warn small">陌生人见面请选公共场所，把行程告诉朋友。</div>';

    rooms.forEach(function (x) {
      var r = x.r;
      var full = r.members.length >= r.max;
      var joined = r.members.some(function (x) { return x.uid === S.uid || x.name === S.me.name; });
      body += '<div class="card tap" onclick="APP.openRoom(\'' + r.id + '\')">' +
        '<div class="row between"><b>' + esc(r.title || '饭局') + '</b>' +
        '<span class="pill' + (full ? ' ok' : '') + '">' + r.members.length + '/' + r.max + '</span></div>' +
        '<div class="meta">' + esc(r.place || '') + (x.d !== null ? ' · ' + distText(x.d) : '') + '</div>' +
        '<div class="meta">' + esc(catName(r.type)) + ' · ' + esc((r.slots || []).join(' / ')) + '</div>' +
        '<div class="meta">' + esc(r.topic) + '</div>' +
        '<div class="mb-chips"><span class="mini">' + esc(r.host) + ' 发起</span>' +
        (joined ? '<span class="mini ok">已加入</span>' : '') + '</div></div>';
    });
    if (!rooms.length) body += '<div class="empty">附近 5km 内暂时没有局</div>';
    return body + tabs();
  }

  function viewRoomDetail() {
    var r = null;
    (S.rooms || []).forEach(function (x) { if (x.id === S.curRoom) r = x; });
    if (!r) return viewNearby();

    var full = r.members.length >= r.max;
    var joined = r.members.some(function (x) { return x.uid === S.uid || x.name === S.me.name; });

    var d = distKm(r);
    var body = header(r.title || '饭局',
      esc(r.place || '') + (d !== null ? ' · ' + distText(d) : ''), 'nearby');
    body += '<div class="card"><div class="row between"><b>' + esc(r.host) + '</b><span class="pill">发起人</span></div>' +
      '<p class="meta">' + esc(r.topic) + '</p>' +
      '<div class="mb-chips"><span class="mini">餐厅：' + esc(r.place || '待定') + '</span>' +
      '<span class="mini">' + esc(catName(r.type)) + '</span>' +
      '<span class="mini">' + r.members.length + '/' + r.max + ' 人</span></div></div>';

    body += '<h2 class="sec">已参加</h2><div class="card">' +
      r.members.map(function (n) {
        var name = (n && n.name) ? n.name : String(n);
        var mine = n && (n.uid === S.uid || n.name === S.me.name);
        return '<span class="mini' + (mine ? ' ok' : '') + '">' + esc(name) + '</span>';
      }).join('') + '</div>';

    body += '<div class="card warn small">第一次见面建议选公共场所，别单独赴约。</div>';

    if (joined) {
      body += '<div class="card note">你已经在这个局里了，可以在「我的局」里看到。</div>';
      body += '<button class="primary big" onclick="APP.go(\'mine\')">去我的局</button>';
    } else if (full) {
      body += '<button class="ghost" disabled>已满员</button>';
    } else {
      body += '<h2 class="sec">你哪个时间有空</h2><div class="card list">' +
        (r.slots || []).map(function (s, i) {
          return '<label class="checkrow"><input type="checkbox" class="avail" value="' + i + '">' +
            '<span>' + esc(s) + '</span></label>';
        }).join('') + '</div>';
      body += '<div class="hint">周边局由发起人定菜系，你只需要选时间和决定来不来。</div>';
      body += '<button class="primary big" onclick="APP.joinRoom()">加入（' + (r.max - r.members.length) + ' 个位置）</button>';
      body += '<button class="ghost" onclick="APP.back(\'nearby\')">先看看别的</button>';
    }
    return body + tabs();
  }

  /* ============ 7. 我 ============ */
  function viewMe() {
    var hosted = S.meals.filter(function (m) { return m.fromMe; }).length;
    var joined = S.meals.filter(function (m) { return !m.fromMe; }).length;
    var decided = S.meals.filter(function (m) { return m.status === 'done'; }).length;

    var body = '<div class="profile"><div class="avatar">' + esc(S.me.avatar) + '</div>' +
      '<div class="pmain">' +
      '<div class="pname tap" onclick="APP.editName()">' + esc(S.me.name) +
      '<i class="edit">改</i></div>' +
      '<div class="pbio tap" onclick="APP.editBio()">' + esc(S.me.bio || '点这里写一句自我介绍') +
      '<i class="edit">改</i></div>' +
      '</div></div>';

    body += '<div class="stats">' +
      '<div><b>' + hosted + '</b><span>发起的局</span></div>' +
      '<div><b>' + joined + '</b><span>参加的局</span></div>' +
      '<div><b>' + decided + '</b><span>定下来的</span></div></div>';

    body += '<h2 class="sec">我的设置</h2><div class="card list">' +
      row('口味档案', T.spiceLabel(S.me.profile.spiceMax) + ' · ' + S.me.profile.cuisine.length + ' 个菜系', 'APP.tastePage()') +
      row('忌口与过敏', S.me.profile.avoid.length ? S.me.profile.avoid.length + ' 项' : '未设置', 'APP.tastePage()') +
      row('我的饭搭子', '群记忆（待开发）', "APP.tip('正式版会记住你们吃过的店、谁忌口什么')") +
      row('隐私与安全', '谁能看到我的忌口', "APP.tip('其他成员只看到汇总，看不到「谁否决了谁」')") +
      row('关于', 'v0.5 · 课程演示版', 'APP.showAbout()') +
      '</div>';
    body += '<button class="ghost" onclick="APP.reset()">清空演示数据</button>';
    return body + tabs();
  }

  /* ============ 8. 口味档案 ============ */
  function viewTaste() {
    var body = header('口味档案', '没开口时按这里的分数算', 'me');
    body += '<h2 class="sec">能吃多辣</h2><div class="chips">' +
      [['完全不辣', 0], ['微辣', 1], ['小辣', 2], ['中辣', 3], ['很辣', 4], ['无辣不欢', 5]].map(function (x) {
        return '<button class="chip ' + (S.me.profile.spiceMax === x[1] ? 'on' : '') +
          '" onclick="APP.setSpice(' + x[1] + ')">' + x[0] + '</button>';
      }).join('') + '</div>' +
      '<div class="hint">你的辣度上限会决定整桌的辣度——辣度有排他性，取最不能吃辣的那个。</div>';

    body += '<h2 class="sec">爱吃的菜系：点大类选，点「展开」选具体</h2>' +
      tastePicker(S.me.profile.cuisine, 'toggleProfileCuisine');

    body += '<h2 class="sec">忌口与过敏</h2><div class="chips wide">' +
      [['花生', 'peanut'], ['海鲜', 'seafood'], ['内脏', 'offal'], ['猪肉', 'pork'],
       ['牛肉', 'beef'], ['香菜', 'cilantro'], ['乳制品', 'dairy'], ['麸质', 'gluten']].map(function (x) {
        var on = S.me.profile.avoid.indexOf(x[1]) > -1;
        return '<button class="chip ' + (on ? 'on' : '') + '" onclick="APP.toggleAvoid(\'' + x[1] + '\')">' +
          x[0] + '</button>';
      }).join('') + '</div>';

    body += '<div class="card note">这里是**长期**的偏好，用来兜底。每次约饭可以另外选"这次想吃什么"，那个权重更高。</div>';
    body += '<button class="primary big" onclick="APP.back(\'me\')">保存并返回</button>';
    return body + tabs();
  }

  function modalHtml() {
    if (!S.modal) return '';
    return '<div class="modal-mask" onclick="APP.closeModal()">' +
      '<div class="modal" onclick="event.stopPropagation()">' +
      '<div class="modal-title">' + esc(S.modal.title) + '</div>' +
      '<div class="modal-body">' + S.modal.body + '</div>' +
      '<button class="primary" onclick="APP.closeModal()">知道了</button>' +
      '</div></div>';
  }

  /* ============ 渲染 ============ */
  /**
   * 只在"换页"时回到顶部；同一页内的勾选、展开、改辣度等操作
   * 会保持当前滚动位置，否则点一下就被弹回最上面，很难用。
   */
  var _lastKey = null;

  function render() {
    // 分享链接落地页：只展示结果卡片，不进入正常流程
    if (S.shared) {
      document.getElementById('app').innerHTML = viewSharedCard(S.shared);
      return;
    }
    var h;
    if (S.view === 'createP') h = viewCreatePrivate();
    else if (S.view === 'createPTaste') h = viewCreateTaste();
    else if (S.view === 'createPub') h = viewCreatePublic();
    else if (S.view === 'taste') h = viewTaste();
    else if (S.view === 'about') h = viewAbout();
    else if (S.view === 'roomDetail') h = viewRoomDetail();
    else if (S.view === 'meal' && S.cur) h = viewMeal();
    else if (S.view === 'result' && S.cur) h = viewResult();
    else if (S.tab === 'mine') h = viewMine();
    else if (S.tab === 'nearby') h = viewNearby();
    else h = viewMe();

    var key = (S.view || '') + '|' + (S.tab || '') + '|' + (S.cur || '');
    var keep = (key === _lastKey);
    var y = keep ? (window.scrollY || window.pageYOffset || 0) : 0;

    document.getElementById('app').innerHTML = h + modalHtml();
    window.scrollTo(0, y);
    _lastKey = key;
  }

  /* ============ 行为 ============ */
  var APP = {
    go: function (tab) { S.tab = tab; S.view = null; S.cur = null; S.curRoom = null; render(); },
    back: function (to) {
      if (to === 'mine') { S.view = null; S.cur = null; S.tab = 'mine'; }
      else if (to === 'nearby') { S.view = null; S.curRoom = null; S.tab = 'nearby'; }
      else if (to === 'me') { S.view = null; S.tab = 'me'; }
      else if (to === 'meal') S.view = 'meal';
      else if (to === 'createP') S.view = 'createP';
      render();
    },
    open: function (id) { S.cur = id; S.view = 'meal'; S.tab = 'mine'; S.tastePick = []; render(); },
    openRoom: function (id) { S.curRoom = id; S.view = 'roomDetail'; S.tab = 'nearby'; render(); },
    tastePage: function () { S.view = 'taste'; S.tab = 'me'; render(); },
    showAbout: function () {
      S.modal = {
        title: '饭否饭否',
        body: '<p class="modal-lead">一个替一群朋友把「今天吃什么」定下来的工具。</p>' +
          '<p>每个人说一句想吃什么，系统先排除吃不了的，再找出没人太委屈的那个方向。</p>' +
          '<p class="modal-dim">v0.5 · 课程演示版 · 不接大模型</p>'
      };
      render();
    },
    closeModal: function () { S.modal = null; render(); },
    tip: function (msg) { alert(msg); },

    /** 邀请链接：?m=局 id，朋友点开直接进这个局 */
    copyInvite: function (id) {
      var base = '';
      try { base = String(location.href).split('?')[0].split('#')[0]; } catch (e) {}
      if (!/^https?:\/\//i.test(base)) {
        return alert('当前是本地文件打开，链接发不了。请用 http://localhost 或线上地址打开。');
      }
      var link = base + '?m=' + encodeURIComponent(id);
      copyText(link, '邀请链接已复制，发给朋友：');
    },

    /* 昵称 / 简介：点一下就改 */
    editName: function () {
      var v = window.prompt('你的昵称（最多 12 个字）', S.me.name || '');
      if (v === null) return;
      v = String(v).trim();
      if (!v) return alert('昵称不能为空');
      if (v.length > 12) return alert('昵称最多 12 个字');
      S.me.name = v;
      // 本地所有局里把自己的名字一并改掉，不然局里还显示旧名
      S.meals.forEach(function (m) {
        (m.members || []).forEach(function (mb) { if (mb.uid === S.uid) mb.name = v; });
      });
      (S.rooms || []).forEach(function (r) {
        (r.members || []).forEach(function (mb) { if (mb.uid === S.uid) mb.name = v; });
        if (r.hostId === S.uid) r.host = v;
      });
      // 服务端里其他人看到的也要改
      if (S.online) API.post('/api/rename', { uid: S.uid, name: v }).then(function () {}, function () {});
      save(); render();
    },
    editBio: function () {
      var v = window.prompt('一句自我介绍（最多 30 个字）', S.me.bio || '');
      if (v === null) return;
      v = String(v).trim();
      if (v.length > 30) return alert('介绍最多 30 个字');
      S.me.bio = v;
      save(); render();
    },
    leaveShared: function () {
      S.shared = null;
      try { location.hash = ''; } catch (e) {}
      S.tab = 'mine'; S.view = null; S.cur = null;
      render();
    },

    /* 左滑：露出「退出 / 完结」；轻点：进入局详情 */
    swStart: function (e) {
      var t = e.touches ? e.touches[0] : e;
      S._sx = t.clientX; S._sy = t.clientY; S._st = Date.now();
    },
    swEnd: function (e, cardId) {
      var t = (e.changedTouches && e.changedTouches[0]) ? e.changedTouches[0] : e;
      var dx = t.clientX - S._sx, dy = t.clientY - S._sy, dt = Date.now() - S._st;
      var card = document.getElementById(cardId);
      if (!card) return;

      var openClass = card.getAttribute('data-open') || 'open';

      if (dx < -40 && Math.abs(dy) < 60) { card.className = 'swipe-card ' + openClass; return; }
      if (dx > 30) { card.className = 'swipe-card'; return; }

      if (Math.abs(dx) < 8 && Math.abs(dy) < 8 && dt < 500) {
        var kind = card.getAttribute('data-tap');
        var target = card.getAttribute('data-target');
        if (kind === 'room') APP.openRoom(target);
        else if (kind === 'meal') APP.open(target);
      }
    },
    /** 删除周边局（全局：所有设备都看不到） */
    deleteRoom: function (id) {
      if (!askConfirm('删除后所有人都看不到这个局，确定吗？')) return;
      if (S.online) API.del('/api/rooms/' + id).then(function () {}, function () {});
      S.rooms = (S.rooms || []).filter(function (r) { return r.id !== id; });
      if (S.curRoom === id) { S.curRoom = null; S.view = null; }
      save(); render();
    },

    /** 退出周边局（只把自己移出） */
    leaveRoom: function (id) {
      var r = null;
      (S.rooms || []).forEach(function (x) { if (x.id === id) r = x; });
      if (!r) return;
      if (!askConfirm('退出后这个局就不在你的列表里了，确定吗？')) return;
      if (S.online) API.post('/api/rooms/' + id + '/leave', { uid: S.uid });
      r.members = (r.members || []).filter(function (mb) { return mb.uid !== S.uid; });
      if (S.curRoom === id) { S.curRoom = null; S.view = null; }
      save(); render();
    },

    /** 删除一条历史局 */
    deleteMeal: function (id) {
      if (!askConfirm('删除这条记录？')) return;
      if (S.online) API.del('/api/meals/' + id).then(function () {}, function () {});
      S.meals = S.meals.filter(function (m) { return m.id !== id; });
      if (S.cur === id) { S.cur = null; S.view = null; }
      save(); render();
    },

    quitMeal: function (id) {
      var m = mealById(id);
      // 周边局退出时，要把自己从原房间成员里删掉，否则房间仍显示「已加入」
      if (m && m.fromRoom) {
        (S.rooms || []).forEach(function (r) {
          var k = r.members.indexOf(S.me.name);
          if (k > -1) r.members.splice(k, 1);
        });
      }
      for (var i = S.meals.length - 1; i >= 0; i--) if (S.meals[i].id === id) S.meals.splice(i, 1);
      if (S.cur === id) { S.cur = null; S.view = null; }
      save(); render();
    },
    finishMeal: function (id) {
      var m = mealById(id);
      if (!m) return;
      m.status = 'done';
      m.decided = (m.result && m.result.top)
        ? m.result.top.leaf.name + ' · ' + (m.result.top.leaf.signature || []).slice(0, 3).join(' · ')
        : '手动完结';
      save(); render();
    },

    /* —— 表单小工具 —— */
    addSlot: function () {
      var box = document.getElementById('slots');
      if (!box) return;
      var d = document.createElement('div');
      d.className = 'slot-row';
      d.innerHTML = '<input class="slot" placeholder="可不填，再填一个时间">';
      box.appendChild(d);
    },
    toggleTpl: function (el) {
      var on = el.className.indexOf('on') > -1;
      var p = el.parentNode, i;
      for (i = 0; i < p.children.length; i++) p.children[i].className = 'chip';
      var inp = document.getElementById('title');
      if (on) { if (inp) inp.value = ''; }
      else { el.className = 'chip on'; if (inp) inp.value = el.textContent; }
    },
    setJoinAs: function (v) { S.joinAs = v; },

    /* —— 发起：私人 —— */
    createPrivate: function () { S.draft = { slots: [''], max: 6 }; S.tastePick = []; S.view = 'createP'; render(); },
    toTaste: function () {
      S.draft = S.draft || {};
      S.draft.title = val('title', '');
      S.draft.slots = valAll('slot');
      S.draft.area = val('area', '');
      S.draft.max = Number(val('max', 6)) || 6;
      S.view = 'createPTaste';
      render();
    },
    toggleTaste: function (id) {
      if (hasTaste(S.tastePick, id)) delTaste(S.tastePick, id);
      else addTaste(S.tastePick, id, T.getLeaf(id) ? 95 : 85);
      render();
    },
    toggleDir: function (id) {
      S.dirOpen[id] = !S.dirOpen[id];
      render();
    },
    toggleExpand: function (catId) {
      S.expanded[catId] = !S.expanded[catId];
      render();
    },
    applyTasteText: function () {
      var txt = val('tasteText', '');
      if (!txt) return;
      var r = P.parse(txt);
      var added = [];
      (r.soft.cuisine || []).forEach(function (c) {
        addTaste(S.tastePick, c.id, c.score);
        added.push(idLabel(c.id));
      });
      if (!added.length) return alert('没认出菜系，试试写具体菜名，比如「潮汕牛肉火锅」');
      alert('已加入：' + added.join('、'));
      render();
    },
    setDraftSpice: function (v) { S.draft.spice = v; render(); },

    publishPrivate: function () {
      var d = S.draft || {};
      var m = {
        id: 'm' + Date.now(), title: d.title || '', slots: d.slots || [], area: d.area || '',
        max: d.max || 6, visibility: 'private', members: [], status: 'live',
        alpha: 0.6, result: null, fromMe: true
      };
      m.members.push({
        uid: 'me', name: S.me.name, role: 'host',
        taste: S.tastePick.slice(),
        spiceMax: (typeof d.spice === 'number') ? d.spice : S.me.profile.spiceMax,
        available: null,
        person: personFrom('me', S.me.name, S.tastePick, (typeof d.spice === 'number') ? d.spice : S.me.profile.spiceMax,
          cuis(S.me.profile.cuisine.map(function (x) { return [x.id, x.score]; })), S.me.profile.avoid)
      });
      /* 正式版：局存在服务端，别人点邀请链接才能进来 */
      if (S.online) {
        m.members[0].uid = S.uid;
        m.hostId = S.uid;
        m.person = undefined;
        API.post('/api/meals', JSON.parse(JSON.stringify(m, function (k, v) {
          return k === 'person' ? undefined : v;      // person 是本地算分缓存，不入库
        }))).then(function (d) {
          var saved = (d && d.id) ? d : m;
          S.meals.unshift(saved);
          S.cur = saved.id; S.view = 'meal'; S.tab = 'mine'; S.tastePick = [];
          save(); render();
        }, function () {
          S.meals.unshift(m);
          S.cur = m.id; S.view = 'meal'; S.tab = 'mine'; S.tastePick = [];
          save(); render();
        });
        return;
      }
      S.meals.unshift(m);
      S.cur = m.id; S.view = 'meal'; S.tab = 'mine'; S.tastePick = [];
      save(); render();
    },

    /* —— 发起：周边 —— */
    createPublic: function () { S.draft = { slots: [''], max: 4 }; S.view = 'createPub'; render(); },
    setFixedType: function (id, el) {
      var p = el.parentNode;
      for (var i = 0; i < p.children.length; i++) p.children[i].className = 'chip';
      if (S.draft.fixedType === id) { S.draft.fixedType = null; el.className = 'chip'; }
      else { S.draft.fixedType = id; el.className = 'chip on'; }
    },
    publishPublic: function () {
      var d = S.draft || {};
      var title = val('title', '');
      var topic = val('topic', '');
      var place = val('place', '');
      var slots = valAll('slot');

      if (!title) return alert('请填写主题');
      if (!topic) return alert('请填写说明，让别人知道这是个什么样的局');
      if (!place) return alert('请填写餐厅名称');
      if (!slots.length) return alert('请至少填一个时间');
      if (!d.fixedType) return alert('请选一个菜系');
      if (!S.loc || !S.loc.lat) return alert('请先获取定位，周边局是按距离推送的');

      var room = {
        id: 'r' + Date.now(), title: title, host: S.me.name, hostId: S.uid,
        type: d.fixedType, topic: topic, place: place, slots: slots,
        lat: S.loc.lat, lng: S.loc.lng,
        max: Number(val('max', 4)) || 4,
        members: [{ uid: S.uid, name: S.me.name }]
      };

      /* 正式版：周边局也要进服务端，否则别的设备看不到 */
      if (S.online) {
        API.post('/api/rooms', room).then(function (res) {
          S.rooms.unshift(res && res.id ? res : room);
          S.draft = null; S.tab = 'nearby'; S.view = null;
          save(); render();
        }, function () {
          S.rooms.unshift(room);
          S.draft = null; S.tab = 'nearby'; S.view = null;
          save(); render();
        });
        return;
      }

      S.rooms.unshift(room);
      S.draft = null; S.tab = 'nearby'; S.view = null;
      save(); render();
    },

    /* 定位：先用浏览器定位，失败就手动选 */
    setSpot: function (name, lat, lng) {
      S.loc = { name: name, lat: lat, lng: lng, manual: true };
      save(); render();
    },
    /**
     * 定位三级链路：设备定位 → 网络位置（IP）→ 手动选点。
     *
     * 浏览器要求"安全上下文"才给定位：https 或 http://localhost。
     * 双击 index.html 用 file:// 打开时，Chrome/Safari 一律拒绝，这是浏览器规定，
     * 不是代码问题——所以这里会自动退到 IP 定位，并把这个原因说清楚。
     */
    /** 定位会触发重渲染，先把表单里已经填好的内容收进 draft，否则会被清空 */
    captureDraft: function () {
      if (!S.draft) return;
      if (document.getElementById('title')) S.draft.title = val('title', '');
      if (document.getElementById('topic')) S.draft.topic = val('topic', '');
      if (document.getElementById('place')) S.draft.place = val('place', '');
      if (document.getElementById('max')) S.draft.max = Number(val('max', 4)) || 4;
      var slots = valAll('slot');
      if (slots.length) S.draft.slots = slots;
    },

    locate: function () {
      APP.captureDraft();
      S.locating = true;
      render();

      var finish = function (lat, lng, name, source) {
        S.locating = false;
        S.loc = { name: name, lat: lat, lng: lng, manual: false, source: source };
        adaptRooms();
        save(); render();
        alert('定位成功：' + name + '\n' + lat.toFixed(4) + ', ' + lng.toFixed(4) +
          '\n周边局已按这里计算 ' + NEARBY_RADIUS_KM + 'km');
      };

      var fail = function (msg) {
        S.locating = false;
        render();
        alert(msg + '\n\n请在浏览器地址栏允许定位后重试，或换用 https / localhost 打开。');
      };

      var ipFallback = function (reason) {
        if (typeof fetch !== 'function') return fail(reason);
        fetch('https://ipapi.co/json/')
          .then(function (r) { return r.json(); })
          .then(function (d) {
            if (typeof d.latitude === 'number' && typeof d.longitude === 'number') {
              finish(d.latitude, d.longitude, d.city || '当前位置', 'ip');
            } else {
              fail(reason);
            }
          })
          .catch(function () { fail(reason); });
      };

      if (!navigator.geolocation) {
        return ipFallback('这个浏览器不支持设备定位。');
      }

      navigator.geolocation.getCurrentPosition(
        function (pos) { finish(pos.coords.latitude, pos.coords.longitude, '当前位置', 'gps'); },
        function (err) {
          var why = (err && err.code === 1)
            ? '浏览器拒绝了定位权限。'
            : '拿不到设备定位（用 file:// 打开时浏览器一律拒绝，需要用 http://localhost 或 https 打开）。';
          ipFallback(why);
        },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
      );
    },

    /* —— 加入私人局 —— */
    preview: function () {
      var txt = (document.getElementById('say') || {}).value || '';
      var box = document.getElementById('preview');
      if (!box) return;
      if (!txt.trim()) { box.innerHTML = ''; return; }
      var r = P.parse(txt);
      if (!r.hits.length) { box.innerHTML = '<div class="pv">没听出具体条件，将按你的档案处理</div>'; return; }
      box.innerHTML = '<div class="pv"><span class="pv-t">识别到</span>' +
        r.hits.map(function (h) { return '<span class="mini ok">' + esc(h.label) + '</span>'; }).join('') +
        '<div class="pv-note">确认加入后才生效</div></div>';
    },
    join: function () {
      var m = mealById(S.cur);
      if (!m) return;
      if (m.members.length >= m.max) return alert('已满员');

      var txt = val('say', '');
      var parsed = P.parse(txt);
      var taste = S.tastePick.slice();
      (parsed.soft.cuisine || []).forEach(function (c) { addTaste(taste, c.id, c.score); });

      var avail = [];
      var els = document.querySelectorAll('.avail');
      for (var i = 0; i < els.length; i++) if (els[i].checked) avail.push(Number(els[i].value));

      var who;

      if (S.online) {
        /* 正式版：以当前用户身份加入 */
        var mine = taste.length ? taste : (S.me.profile.cuisine || []).slice();
        who = {
          uid: S.uid,
          name: S.me.name,
          role: 'guest',
          taste: mine,
          spiceMax: (parsed.hard.spiceMax != null) ? parsed.hard.spiceMax : S.me.profile.spiceMax,
          available: avail.length ? avail : null
        };
        who.person = personFrom(who.uid, who.name, mine, who.spiceMax,
          cuis((S.me.profile.cuisine || []).map(function (x) { return [x.id, x.score]; })),
          (S.me.profile.avoid || []).concat(parsed.hard.avoid || []));
      } else {
        var p = personaById(S.joinAs);
        if (!p) return;
        if (!taste.length) taste = (p.taste || []).map(function (id) { return { id: id, score: 90 }; });
        who = {
          uid: p.uid, name: p.name, role: 'guest', taste: taste,
          spiceMax: (parsed.hard.spiceMax != null) ? parsed.hard.spiceMax : p.spice,
          available: avail.length ? avail : null
        };
        who.person = personFrom(p.uid, p.name, taste, who.spiceMax, cuis(p.profile),
          (p.avoid || []).concat(parsed.hard.avoid || []));
      }

      if (m.members.some(function (x) { return x.uid === who.uid; })) return alert('你已经在这个局里了');

      m.members.push(who);
      S.tastePick = [];

      if (S.online) {
        var wire = JSON.parse(JSON.stringify(who, function (k, v) {
          return k === 'person' ? undefined : v;
        }));
        API.post('/api/meals/' + m.id + '/join', { member: wire }).then(function (d) {
          if (d && d.id) m.members = d.members;
          save(); render();
        }, function () { save(); render(); });
        return;
      }
      save(); render();
    },

    /* —— 加入周边 —— */
    joinRoom: function () {
      var r = null;
      (S.rooms || []).forEach(function (x) { if (x.id === S.curRoom) r = x; });
      if (!r) return;
      if (r.members.length >= r.max) return alert('已满员');

      var avail = [], els = document.querySelectorAll('.avail');
      for (var i = 0; i < els.length; i++) if (els[i].checked) avail.push(Number(els[i].value));

      var ti = E.timeIntersection(r.slots, [{ name: S.me.name, available: avail.length ? avail : null }]);
      var finalSlot = ti.common.length ? ti.common[0] : (ti.best ? ti.best.slot : '');

      var meMem = { uid: S.uid, name: S.me.name };
      if (!r.members.some(function (x) { return x.uid === S.uid; })) r.members.push(meMem);

      /* 正式版：只记在房间里，房间本身会在「我的局」里列出 */
      if (S.online) {
        API.post('/api/rooms/' + r.id + '/join', { member: meMem }).then(function () {
          save(); render();
        }, function () { save(); render(); });
        return;
      }

      var m = {
        id: 'rm' + Date.now(), title: r.title || '周边饭局', host: r.host,
        slots: finalSlot ? [finalSlot] : (r.slots || []),
        area: r.area || '', max: r.max, fixedType: r.type,
        members: [{
          uid: 'me', name: S.me.name, role: 'guest',
          taste: [{ id: r.type, score: 90 }], spiceMax: S.me.profile.spiceMax, available: null,
          person: personFrom('me', S.me.name, [{ id: r.type, score: 90 }], S.me.profile.spiceMax,
            cuis(S.me.profile.cuisine.map(function (x) { return [x.id, x.score]; })), S.me.profile.avoid)
        }],
        status: 'live', alpha: 0.6, result: null, fromMe: false, fromRoom: true
      };
      // 离线演示：把房间里其他成员也拉进这个本地局，按发起人定的菜系参与
      r.members.forEach(function (mb) {
        if (mb.uid === S.uid) return;
        var name = mb.name || '朋友';
        var p = PERSONAS[name.length % PERSONAS.length];
        m.members.push({
          uid: mb.uid || ('r_' + name), name: name, role: 'guest',
          taste: [{ id: r.type, score: 90 }], spiceMax: p.spice, available: null,
          person: personFrom(mb.uid || ('r_' + name), name, [{ id: r.type, score: 90 }],
            p.spice, cuis(p.profile), p.avoid || [])
        });
      });

      S.meals.unshift(m);
      S.cur = m.id; S.view = 'meal'; S.tab = 'mine';
      save(); render();
    },

    /* —— 出结果 —— */
    /** quiet = true 用于后台自动重算，不弹提示、不改当前页面 */
    solve: function (quiet) {
      var m = mealById(S.cur);
      if (!m || !m.members.length) return quiet ? null : alert('还没人加入');
      var people = m.members.map(function (x) {
        return x.person || personFrom(x.uid, x.name, x.taste || [], x.spiceMax, [], x.avoid || []);
      });
      m.result = E.solve({ people: people, context: { partySize: people.length, alpha: m.alpha } });
      if (!quiet) S.view = 'result';
      save(); render();
    },
    setAlpha: function (v) {
      var m = mealById(S.cur);
      if (!m) return;
      m.alpha = Number(v);
      var people = m.members.map(function (x) { return x.person; });
      m.result = E.solve({ people: people, context: { partySize: people.length, alpha: m.alpha } });
      save(); render();
    },
    /* 直接分享这一页：结果本身就是卡片，不再有"选一个再生成"的步骤 */
    shareResult: function () {
      var m = mealById(S.cur);
      if (!m || !m.result || !m.result.top) return;
      var r = m.result;

      var ti = (m.slots && m.slots.length) ? E.timeIntersection(m.slots, m.members) : null;
      var when = ti ? (ti.common.length ? ti.common[0] : (ti.best ? ti.best.slot : '')) : '';

      var lines = [];
      lines.push('【' + (m.title || '饭局') + '】' + (when ? when + ' · ' : '') + m.members.length + ' 人');
      var pl = r.picks || r.ranking.slice(0, 3);
      var cn = ['', '一', '两', '三'];
      lines.push(pl.length >= 2 ? '今晚' + cn[pl.length] + '个方向：' : '今晚的方向：');
      pl.forEach(function (p, i) {
        lines.push((i + 1) + '. ' + p.leaf.name +
          '（' + (p.leaf.signature || []).slice(0, 2).join('·') + '）' + p.wanted + ' 人想吃');
      });
      lines.push('—— 饭否饭否');

      /* 本地文件（file://）打不开时生成不了"别人能访问"的链接，
         这种情况直接复制结果文字，并说明原因，不能静默失败。 */
      var base = '';
      try { base = String(location.href).split('#')[0]; } catch (e) {}

      if (!/^https?:\/\//i.test(base)) {
        copyText(lines.join('\n'), '当前是用本地文件打开的，生成不了可转发的链接。已复制结果文字：');
        return;
      }

      var payload = buildResultPayload(m, r, when);

      var doShare = function (link) {
        // 系统分享面板存在时先试它，失败就退回复制，绝不静默
        if (navigator.share) {
          try {
            navigator.share({ title: m.title || '饭局', url: link })
              .then(function () {}, function () { copyText(link, '链接已复制，发到群里即可：'); });
            return;
          } catch (e) { /* 落到复制 */ }
        }
        copyText(link, '链接已复制，发到群里即可：');
      };

      /* 有服务端：结果存服务端，链接只带短 id（完整结果很长，塞不下 URL） */
      if (S.online) {
        API.post('/api/shares', { payload: payload }).then(function (d) {
          if (d && d.id) {
            doShare(base + '?s=' + d.id);
          } else {
            doShare(base + '#r=' + encodeURIComponent(JSON.stringify(payload)));
          }
        }, function () {
          doShare(base + '#r=' + encodeURIComponent(JSON.stringify(payload)));
        });
        return;
      }

      doShare(base + '#r=' + encodeURIComponent(JSON.stringify(payload)));
    },
    copyShare: function () {
      var m = mealById(S.cur);
      if (!m || !m.result || !m.result.top) return;
      var top = m.result.top;
      var ti = (m.slots && m.slots.length) ? E.timeIntersection(m.slots, m.members) : null;
      var when = ti && ti.common.length ? ti.common[0]
        : (ti && ti.best ? ti.best.slot + '（' + ti.best.count + '/' + m.members.length + ' 人有空）'
        : (m.slots && m.slots[0] ? m.slots[0] : '时间待定'));
      var text = '【' + (m.title || '饭局') + '】' + when + (m.area ? ' · ' + m.area : '') + '\n' +
        '今晚就吃：' + top.leaf.name + '\n' + (top.leaf.signature || []).slice(0, 3).join(' · ') + '\n' +
        m.members.length + ' 人 · ' + top.satisfied + '/' + m.members.length + ' 人接受\n' +
        '辣度上限：' + m.result.groupConstraint.spiceLabel + '（' + m.result.groupConstraint.spiceDecidedBy + ' 定）\n' +
        '—— 饭否饭否';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { alert('已复制'); }, function () { alert(text); });
      } else alert(text);
    },

    /* —— 演示剧本 —— */
    loadDemo: function () {
      var m = {
        id: 'demo' + Date.now(), title: '每周一聚',
        slots: ['周五 18:30', '周六 12:00'], area: '南门 1.5km 内',
        max: 6, visibility: 'private', members: [], status: 'live', alpha: 0.6, result: null, fromMe: true
      };
      var cfg = [
        ['p_zhang', ['chuanyu', 'hotpot'], 5, [0]],
        ['p_li', ['yuegang', 'japanese'], 0, [0, 1]],
        ['p_wang', ['jiangzhe', 'qingshi'], 1, [1]],
        ['p_zhao', ['hotpot', 'bbq'], 4, [0, 1]],
        ['p_chen', [], 3, null],
        ['p_liu', ['japanese', 'seasia'], 3, [1]]
      ];
      cfg.forEach(function (c) {
        var p = personaById(c[0]);
        m.members.push({
          uid: p.uid, name: p.name, spiceMax: c[2], available: c[3],
          taste: c[1].map(function (id) { return { id: id, score: 90 }; }),
          person: personFrom(p.uid, p.name, c[1].map(function (id) { return { id: id, score: 90 }; }), c[2], cuis(p.profile), p.avoid || [])
        });
      });
      S.meals.unshift(m);
      S.cur = m.id; S.view = 'meal'; S.tab = 'mine';
      save(); render();
    },

    /* —— 档案 —— */
    setSpice: function (v) { S.me.profile.spiceMax = v; save(); render(); },
    toggleProfileCuisine: function (id) {
      if (hasTaste(S.me.profile.cuisine, id)) delTaste(S.me.profile.cuisine, id);
      else addTaste(S.me.profile.cuisine, id, T.getLeaf(id) ? 95 : 85);
      save(); render();
    },
    toggleAvoid: function (v) {
      var l = S.me.profile.avoid, i = l.indexOf(v);
      if (i > -1) l.splice(i, 1); else l.push(v);
      save(); render();
    },
    reset: function () {
      try { localStorage.removeItem('fanfou_v3'); } catch (e) {}
      S.meals = []; S.cur = null; S.view = null;
      S.me.profile = { spiceMax: 3, cuisine: [], avoid: [] };
      S.rooms = JSON.parse(JSON.stringify(ROOMS));
      render();
    }
  };

  /** 统一构造引擎输入：本局口味（主要）+ 档案（参考） */
  function personFrom(uid, name, tasteList, spiceMax, profileCuisine, avoid) {
    return {
      uid: uid, name: name,
      hard: {
        spiceMax: (typeof spiceMax === 'number') ? spiceMax : 3,
        avoid: (avoid || []).slice()
      },
      soft: {
        cuisineNow: (tasteList || []).slice(),
        cuisine: profileCuisine || [],
        mood: {}, avoidRecent: [], recent: []
      }
    };
  }

  /** 邀请链接 ?m=xxx：直接打开这个局 */
  function openDeepLink() {
    var mid = '';
    try {
      var m = /[?&]m=([^&]+)/.exec(String(location.search || ''));
      if (m) mid = decodeURIComponent(m[1]);
    } catch (e) {}
    if (mid && mealById(mid)) {
      S.cur = mid; S.view = 'meal'; S.tab = 'mine';
    }
  }

  window.APP = APP;
  S.shared = parseShareHash();

  /* ?s=短链接：结果快照存在服务端，取回来渲染 */
  (function loadSharedQuery() {
    var mm = /[?&]s=([^&]+)/.exec(String((typeof location !== 'undefined' && location.search) || ''));
    if (!mm || typeof fetch !== 'function') return;
    fetch('/api/shares/' + encodeURIComponent(mm[1]), { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && d.payload) { S.shared = d.payload; render(); } })
      .catch(function () {});
  })();

  load();
  ensureUid();
  render();

  /* 探测共享服务端：有就是正式版（多人共享），没有就退回本地单机模式 */
  if (typeof fetch === 'function') {
    fetch('/api/all', { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !d.meals) return;
        S.online = true;
        S.meals = d.meals;
        S.rooms = d.rooms || [];
        openDeepLink();
        render();

        /* 停在一局里时定期刷新，能看到别人刚加入的条件 */
        setInterval(function () {
          if (!S.online) return;

          /* 在某一局里：刷新成员（能看到别人刚加入） */
          if ((S.view === 'meal' || S.view === 'result') && S.cur) {
            syncMeal(S.cur);
            return;
          }
          /* 在周边列表：刷新房间（能看到别的设备刚发的局） */
          if (!S.view && (S.tab === 'mine' || S.tab === 'nearby')) syncRooms();
        }, 5000);
      }, function () { /* 没有服务端：保持单机模式 */ });
  }
})();
