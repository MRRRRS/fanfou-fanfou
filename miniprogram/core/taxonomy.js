/**
 * taxonomy.js —— 品类树 v0.3
 * ------------------------------------------------------------------
 * v0.3 相对 v0.2 的根本变化（依据用户批注重构）：
 *
 *   1. 层级语义重新定义：
 *        一级类 = 菜系（赣鄂、粤港…）
 *        细分品类 = 一类"店"（江西小炒馆、肠粉店、潮汕牛肉火锅店）
 *        招牌菜 = 让人一眼有食欲、认得出这是什么的具体菜
 *
 *      教训：v0.2 把"一道菜"当成了"一类店"——水煮鱼、麻婆豆腐、
 *      藜蒿炒腊肉都不是独立业态，它们是店里的招牌。所以项目里
 *      不再有"看不懂的菜系名"，卡片上永远同时出现【店型 + 招牌菜】。
 *
 *   2. 新增 signature（招牌菜数组）：这是用户"通过分类选饭店"的唯一抓手。
 *      同时 signature 参与文本匹配，用户说"想吃水煮鱼"也能命中川味家常菜馆。
 *
 *   3. 新增 disabled（留档）：用户否掉的项不删除，标记为留档，
 *      供后续"一人食选择模块"复用，不进入聚餐候选池。
 *
 *   4. 新增 remark（批注）：保留用户在表格里写的判断依据，便于追溯。
 *
 *   5. 地方菜系展开成具体店型：云贵桂拆出铜锅饭、汽锅鸡、烙锅、酸汤鱼；
 *      闽台琼拆出姜母鸭、卤肉饭；粤港补上干蒸、肠粉。
 *
 * 分层：family → category → leaf
 * 继承：BASE ← category.defaults ← leaf（数组字段替换）
 * 小程序兼容：CommonJS，无可选链。
 * ------------------------------------------------------------------
 */

const TAXONOMY_VERSION = '0.3.0';

/* ==================================================================
 * 一、受控词表
 * ================================================================== */

const ENUMS = {
  family: {
    cn: '中餐',
    jpkr: '日韩',
    sea: '东南亚·南亚',
    west: '西式',
    light: '简餐·轻食',
    dessert: '饮品·甜品'
  },

  form: {
    hotpot: '火锅',
    bbq: '烧烤烤肉',
    stirfry: '小炒正餐',
    noodle: '粉面',
    rice: '饭类',
    snack: '快餐小吃',
    dessert: '甜品饮品'
  },

  role: {
    main: '正餐',
    snack: '小吃/加餐',
    dessert: '甜品饮品'
  },

  scene: {
    breakfast: '早餐',
    lunch: '午餐',
    dinner: '晚餐',
    supper: '夜宵',
    teatime: '下午茶',
    quick: '随时快餐'
  },

  flavor: [
    '清淡', '鲜', '咸鲜', '酱香', '甜', '酸甜',
    '酸', '麻辣', '香辣', '鲜辣', '香料', '重口', '奶香', '油炸'
  ],

  ambience: {
    quiet: '安静聊天',
    lively: '热闹',
    photogenic: '出片',
    private_room: '包间',
    group_friendly: '适合多人点菜',
    outdoor: '户外/露天'
  },

  spice: { 0: '不辣', 1: '微辣', 2: '小辣', 3: '中辣', 4: '很辣', 5: '重辣' },
  spiceAdj: { 0: '不可调', 1: '可少辣', 2: '可做不辣' },
  numb: { 0: '不麻', 1: '微麻', 2: '中麻', 3: '重麻' },

  diet: {
    vegetarian_ok: '蛋奶素可吃',
    vegan_ok: '全素可吃',
    halal_ok: '清真可吃',
    gluten_free_ok: '无麸质可吃'
  },

  contains: {
    pork: '猪肉', beef: '牛肉', lamb: '羊肉', poultry: '禽类',
    offal: '内脏', seafood: '海鲜', shellfish: '贝类', raw: '生食',
    peanut: '花生', tree_nut: '坚果', dairy: '乳制品', gluten: '麸质',
    egg: '鸡蛋', soy: '大豆', sesame: '芝麻',
    cilantro: '香菜', garlic: '蒜', onion: '葱'
  }
};

/* ==================================================================
 * 二、全局默认
 * ================================================================== */

const BASE = {
  spice: 1, spiceAdj: 1,
  numb: 0, numbAdj: 1,
  oil: 3,
  price: [50, 100],
  duration: 75,
  role: 'main',
  scene: ['lunch', 'dinner'],
  flavor: ['咸鲜'],
  ambience: ['lively'],
  group: 3,
  wait: 15,
  form: 'stirfry',
  diet: [],
  contains: [],
  removable: ['cilantro', 'onion'],
  signature: [],      // 招牌菜：给用户看的"这个店能吃到啥"
  disabled: false     // true = 留档，不进入聚餐候选
};

/* ==================================================================
 * 三、品类树
 * ================================================================== */

const CATEGORIES = [

  /* ================= 1. 川菜 ================= */
  {
    id: 'chuanyu',
    name: '川菜',
    family: 'cn',
    aliases: ['川菜', '川渝', '四川菜', '重庆菜', '巴蜀菜'],
    defaults: {
      spice: 3, spiceAdj: 1, numb: 2, numbAdj: 1, oil: 4,
      price: [50, 90], scene: ['dinner'],
      flavor: ['麻辣', '重口'],
      ambience: ['lively', 'group_friendly'],
      group: 3, wait: 15, form: 'stirfry', removable: ['cilantro']
    },
    leaves: [
      { key: 'jiachang', name: '川味家常菜馆', detail: '回锅肉、鱼香肉丝、宫保鸡丁，小馆子最常见', signature: ['回锅肉', '鱼香肉丝', '宫保鸡丁', '水煮鱼', '麻婆豆腐'], aliases: ['川菜馆', '川味家常'], contains: ['pork', 'peanut'] },
      { key: 'suancai_yu', name: '酸菜鱼', detail: '老坛酸菜配鱼片，酸鲜微辣，多数店能做不辣版', signature: ['老坛酸菜鱼', '金汤酸菜鱼', '番茄鱼片'], aliases: ['酸菜鱼', '酸汤鱼片'], spice: 2, spiceAdj: 2, flavor: ['酸', '鲜', '香辣'], contains: ['seafood'] },
      { key: 'mala_xiangguo', name: '麻辣香锅', detail: '自选食材干锅爆炒，辣度可选，一人也能点', signature: ['麻辣香锅', '干锅牛蛙', '干锅花菜'], aliases: ['香锅', '干锅'], spice: 4, numb: 2, group: 3, diet: ['vegetarian_ok'] },
      { key: 'jianghu_cai', name: '川菜小酒馆', detail: '江湖菜配酒，辣子鸡、毛血旺，可久坐', signature: ['辣子鸡', '毛血旺', '蒜泥白肉', '冷吃兔'], aliases: ['江湖菜', '川菜bistro', '川式小酒馆', '小酒馆'], spice: 4, group: 4, contains: ['offal'], ambience: ['lively', 'private_room'] },
      { key: 'bobo_ji', name: '钵钵鸡', detail: '冷锅串串，藤椒或红油，按签计价', signature: ['红油钵钵鸡', '藤椒钵钵鸡', '冰粉'], aliases: ['钵钵鸡', '钵钵'], spice: 4, price: [30, 55], scene: ['quick', 'lunch', 'supper'], duration: 45, group: 2, form: 'snack', role: 'snack', contains: ['poultry'] },
      { key: 'shuizhu_yu', name: '水煮鱼', detail: '红油铺面，鱼片滑嫩', signature: ['水煮鱼', '水煮肉片'], aliases: ['水煮鱼'], spice: 4, contains: ['seafood'], disabled: true, remark: '一般出现在川味家常菜' },
      { key: 'mapo_doufu', name: '麻婆豆腐', detail: '麻辣鲜香，配一碗白饭', signature: ['麻婆豆腐'], aliases: ['麻婆豆腐'], spice: 3, numb: 3, group: 2, diet: ['vegetarian_ok'], disabled: true, remark: '归入川味家常菜的招牌' },
      { key: 'koushui_ji', name: '口水鸡', detail: '红油凉菜，麻辣爽口', signature: ['口水鸡', '夫妻肺片'], aliases: ['口水鸡', '夫妻肺片'], spice: 3, group: 2, contains: ['poultry'], disabled: true, remark: '归入川味家常菜的招牌' },
      { key: 'qingtang_chuan', name: '清汤川菜', detail: '开水白菜、鸡豆花、樟茶鸭', signature: ['开水白菜', '鸡豆花', '樟茶鸭'], aliases: ['开水白菜', '鸡豆花'], spice: 0, numb: 0, group: 3, price: [70, 130], flavor: ['清淡', '鲜'], disabled: true, remark: '真的有这东西吗（用户存疑，先留档）' },
      { key: 'douhua_fan', name: '豆花饭', detail: '豆花配蘸水，川渝家常', signature: ['豆花饭', '荤豆花'], aliases: ['豆花饭', '豆花'], spice: 2, price: [15, 30], scene: ['quick', 'lunch'], duration: 30, group: 1, form: 'rice', disabled: true, remark: '这是什么东西（用户不认识，留档）' }
    ]
  },

  /* ================= 2. 湘菜 ================= */
  {
    id: 'xiang',
    name: '湘菜',
    family: 'cn',
    aliases: ['湘菜', '湖南菜', '长沙菜'],
    defaults: {
      spice: 3, spiceAdj: 1, numb: 1, oil: 4,
      price: [50, 90], scene: ['dinner'],
      flavor: ['香辣', '重口'],
      ambience: ['lively'],
      group: 3, wait: 12, form: 'stirfry', removable: ['cilantro']
    },
    leaves: [
      { key: 'xiaochao', name: '湘式小炒', detail: '农家小炒肉、辣椒炒肉，下饭神器', signature: ['农家小炒肉', '辣椒炒肉', '湘西腊肉', '腊味合蒸'], aliases: ['湘菜馆', '小炒肉', '农家小炒肉', '辣椒炒肉'], price: [45, 80], contains: ['pork'] },
      { key: 'duojiao_yutou', name: '剁椒鱼头', detail: '整只胖头鱼铺剁椒，通常配面条拌汤', signature: ['剁椒鱼头', '鱼头泡饼'], aliases: ['剁椒鱼头', '鱼头'], price: [60, 110], group: 4, contains: ['seafood'] },
      { key: 'kouwei_xia', name: '口味虾', detail: '夏夜标配，油焖或蒜蓉，需上手剥', signature: ['口味虾', '油焖大虾', '蒜蓉小龙虾'], aliases: ['小龙虾', '口味虾', '油焖大虾'], price: [70, 130], scene: ['supper', 'dinner'], duration: 100, wait: 30, group: 4, contains: ['seafood', 'shellfish'] },
      { key: 'leijiao_pidan', name: '擂辣椒皮蛋', detail: '烧辣椒擂碎拌皮蛋，一道凉菜', signature: ['擂辣椒皮蛋', '烧辣椒'], aliases: ['擂辣椒', '擂辣椒皮蛋'], spice: 3, price: [20, 40], group: 1, role: 'snack', contains: ['egg'] },
      { key: 'xiangxi_lawei', name: '湘西腊味', detail: '腊肉、腊肠、腊鱼，烟熏咸香', signature: ['腊肉炒蒜苗', '腊味合蒸'], aliases: ['腊味', '湘西腊肉', '腊肉'], price: [50, 90], contains: ['pork'], disabled: true, remark: '没有主推腊味的饭店，归入湘式小炒的招牌' }
    ]
  },

  /* ================= 3. 赣鄂 ================= */
  {
    id: 'gane',
    name: '赣鄂',
    family: 'cn',
    aliases: ['赣菜', '江西菜', '南昌菜', '鄂菜', '湖北菜', '楚菜'],
    defaults: {
      spice: 2, spiceAdj: 1, numb: 0, oil: 3,
      price: [45, 85], scene: ['lunch', 'dinner'],
      flavor: ['咸鲜', '鲜辣'],
      ambience: ['lively', 'group_friendly'],
      group: 3, wait: 15, form: 'stirfry', removable: ['cilantro', 'garlic']
    },
    leaves: [
      { key: 'yugan_lajiao', name: '江西小炒', detail: '江西菜馆，鲜辣咸香，藜蒿季节限定', signature: ['余干辣椒炒肉', '藜蒿炒腊肉', '井冈烟笋炒肉', '米粉蒸肉'], aliases: ['江西菜馆', '余干辣椒炒肉', '赣菜馆'], subgroup: '江西', spice: 3, contains: ['pork'] },
      { key: 'lianhua_xueya', name: '莲花血鸭', detail: '萍乡名菜，鸭血裹碎肉，鲜辣下饭', signature: ['莲花血鸭', '血鸭'], aliases: ['莲花血鸭', '血鸭'], subgroup: '江西', spice: 3, contains: ['poultry'] },
      { key: 'sanbei_ji', name: '三杯鸡', detail: '米酒、酱油、麻油各一杯，瓦罐收汁', signature: ['三杯鸡', '啤酒鸭'], aliases: ['三杯鸡', '宁都三杯鸡'], subgroup: '江西', contains: ['poultry'] },
      { key: 'poyang_yutou', name: '鄱阳湖鱼头', detail: '白浇雄鱼头，汤汁拌饭', signature: ['白浇雄鱼头', '胖鱼头'], aliases: ['鄱阳湖鱼头', '白浇鱼头', '胖鱼头'], subgroup: '江西', price: [60, 110], group: 4, contains: ['seafood'] },
      { key: 'guiyu_zhufen', name: '鳜鱼煮粉', detail: '鱼汤煮米粉，鲜辣浓稠', signature: ['鳜鱼煮粉', '鱼煮粉'], aliases: ['鳜鱼煮粉', '鱼煮粉'], subgroup: '江西', form: 'noodle', spice: 2, contains: ['seafood', 'gluten'] },
      { key: 'sijiwangyue', name: '江西粉蒸', detail: '粉蒸肉、粉蒸排骨，一笼一笼上', signature: ['粉蒸肉', '粉蒸排骨', '四星望月'], aliases: ['四星望月', '兴国粉蒸', '粉蒸菜'], subgroup: '江西', group: 4, remark: '原名"四星望月"看不懂，改成朴素的名字' },
      { key: 'lianou_paigu', name: '莲藕排骨汤', detail: '湖北煨汤代表，粉藕煨到酥烂', signature: ['排骨藕汤', '莲藕排骨汤'], aliases: ['莲藕排骨汤', '排骨藕汤', '煨汤'], subgroup: '湖北', spice: 0, flavor: ['清淡', '鲜'], group: 3, contains: ['pork'] },
      { key: 'mianyang_zhengcai', name: '沔阳三蒸（粉蒸肉·蒸鱼）', detail: '粉蒸肉、蒸鱼、蒸菜，一笼三样', signature: ['粉蒸肉', '粉蒸鱼', '蒸茼蒿'], aliases: ['沔阳三蒸', '粉蒸肉'], subgroup: '湖北', contains: ['pork'] },
      { key: 'wuchang_yu', name: '武昌鱼', detail: '清蒸或红烧，湖北江鲜', signature: ['清蒸武昌鱼', '红烧武昌鱼'], aliases: ['武昌鱼', '清蒸武昌鱼'], subgroup: '湖北', spice: 0, price: [55, 95], contains: ['seafood'] },
      { key: 'lihao_larou', name: '藜蒿炒腊肉', detail: '鄱阳湖藜蒿配腊肉，春季限定', signature: ['藜蒿炒腊肉'], aliases: ['藜蒿炒腊肉', '藜蒿'], subgroup: '江西', price: [45, 80], contains: ['pork'], disabled: true, remark: '归入江西小炒的招牌' },
      { key: 'jinggang_yansun', name: '井冈烟笋', detail: '烟熏笋干炒肉', signature: ['井冈烟笋炒肉'], aliases: ['井冈烟笋', '烟笋'], subgroup: '江西', contains: ['pork'], disabled: true, remark: '归入江西小炒的招牌' }
    ]
  },

  /* ================= 4. 粤港 ================= */
  {
    id: 'yuegang',
    name: '粤港',
    family: 'cn',
    aliases: ['粤菜', '广东菜', '广府菜', '潮汕菜', '客家菜', '港式', '广式'],
    defaults: {
      spice: 0, spiceAdj: 1, numb: 0, oil: 2,
      price: [60, 120], scene: ['lunch', 'dinner'],
      flavor: ['鲜', '清淡'],
      ambience: ['lively', 'group_friendly'],
      group: 4, wait: 20, form: 'stirfry', removable: ['cilantro', 'garlic']
    },
    leaves: [
      { key: 'zaocha', name: '广式早茶', detail: '一盅两件，推车或扫码点，适合上午', signature: ['虾饺', '干蒸烧卖', '豉汁凤爪', '叉烧包', '肠粉'], aliases: ['早茶', '饮茶', '点心', '虾饺', '烧卖', '广式点心', '一盅两件'], subgroup: '广府', price: [60, 110], scene: ['breakfast', 'lunch', 'teatime'], duration: 90, wait: 30 },
      { key: 'changfen', name: '肠粉', detail: '抽屉肠粉或布拉肠，现蒸现卖，早餐宵夜都开', signature: ['牛肉肠粉', '鲜虾肠粉', '鸡蛋肠粉'], aliases: ['肠粉', '抽屉肠粉', '布拉肠', '肠粉店'], subgroup: '广府', price: [12, 25], scene: ['breakfast', 'quick', 'lunch', 'supper'], duration: 25, wait: 8, group: 1, form: 'snack', disabled: true },
      { key: 'ganzheng', name: '干蒸', detail: '干蒸烧卖档，一笼一笼蒸，配粥或肠粉', signature: ['干蒸烧卖', '干蒸牛肉', '糯米鸡'], aliases: ['干蒸', '干蒸烧卖', '烧卖档'], subgroup: '广府', price: [12, 25], scene: ['breakfast', 'quick', 'lunch'], duration: 25, wait: 8, group: 1, form: 'snack', contains: ['pork'] },
      { key: 'shaola', name: '烧腊', detail: '烧鹅、叉烧、油鸡，配白饭或例牌', signature: ['烧鹅', '蜜汁叉烧', '油鸡', '烧肉'], aliases: ['烧腊', '烧鹅', '叉烧', '油鸡', '烧味'], subgroup: '广府', price: [30, 60], scene: ['quick', 'lunch', 'dinner'], duration: 40, group: 2, contains: ['pork', 'poultry'] },
      { key: 'baozaifan', name: '煲仔饭', detail: '腊味或滑鸡瓦煲现焖，锅巴最香', signature: ['腊味煲仔饭', '窝蛋牛肉煲仔饭'], aliases: ['煲仔饭', '腊味煲仔饭'], subgroup: '广府', price: [30, 60], duration: 60, group: 2, contains: ['pork'] },
      { key: 'shaguozhou', name: '潮汕砂锅粥', detail: '海鲜粥、蟹粥，宵夜首选', signature: ['海鲜砂锅粥', '膏蟹粥'], aliases: ['砂锅粥', '潮汕粥', '海鲜粥'], subgroup: '潮汕', price: [60, 100], scene: ['dinner', 'supper'], duration: 80, contains: ['seafood', 'shellfish'], form: 'rice' },
      { key: 'lue', name: '潮汕卤鹅', detail: '狮头鹅卤制，配蒜泥白醋', signature: ['卤鹅', '卤水拼盘', '鹅肝'], aliases: ['卤鹅', '狮头鹅', '潮汕卤味'], subgroup: '潮汕', price: [40, 70], duration: 60, group: 3, contains: ['poultry'] },
      { key: 'shunde_cai', name: '顺德桑拿鸡', detail: '桑拿做法，鸡肉和海鲜用蒸汽焖熟，配毋米粥', signature: ['桑拿鸡', '桑拿鱼', '毋米粥'], aliases: ['顺德菜', '凤城菜', '桑拿鸡', '桑拿鱼'], subgroup: '广府', price: [60, 110], duration: 85, remark: '品类名改成"顺德菜/桑拿鸡"，带出招牌' },
      { key: 'yue_jiachang', name: '粤式家常', detail: '老火汤、白切鸡、豉油鸡，少辣少油', signature: ['白切鸡', '豉油鸡', '老火例汤', '清蒸鱼'], aliases: ['粤菜馆', '老火汤', '白切鸡', '粤式家常'], subgroup: '广府', price: [50, 90], duration: 80, group: 3, diet: ['vegetarian_ok'], contains: ['poultry', 'pork'] },
      { key: 'kejia_cai', name: '客家菜', detail: '盐焗鸡、梅菜扣肉、酿豆腐', signature: ['盐焗鸡', '梅菜扣肉', '酿豆腐'], aliases: ['客家菜', '盐焗鸡', '梅菜扣肉'], subgroup: '客家', price: [50, 90], duration: 85, group: 3, contains: ['poultry', 'pork'] },
      { key: 'chachanting', name: '港式茶餐厅', detail: '菠萝油、碟头饭、丝袜奶茶，平价又快', signature: ['菠萝油', '干炒牛河', '丝袜奶茶', '碟头饭'], aliases: ['茶餐厅', '港式茶餐厅', '菠萝油', '碟头饭', '丝袜奶茶', '西多士'], subgroup: '港式', price: [40, 80], scene: ['lunch', 'teatime', 'dinner'], duration: 55, wait: 10, group: 3, contains: ['pork', 'gluten', 'dairy'] },
      { key: 'chaozhou_daleng', name: '潮州打冷', detail: '卤水、鱼饭、冻蟹，配白粥', signature: ['鱼饭', '冻蟹', '卤水鹅片'], aliases: ['打冷', '潮州打冷', '鱼饭'], subgroup: '潮汕', price: [70, 130], duration: 90, group: 4, contains: ['seafood', 'shellfish'] }
    ]
  },

  /* ================= 5. 江浙沪 ================= */
  {
    id: 'jiangzhe',
    name: '江浙沪',
    family: 'cn',
    aliases: ['苏菜', '浙菜', '沪菜', '江浙菜', '上海菜', '本帮菜', '杭帮菜', '淮扬菜'],
    defaults: {
      spice: 0, spiceAdj: 1, numb: 0, oil: 2,
      price: [60, 110], scene: ['lunch', 'dinner'],
      flavor: ['咸鲜', '酱香', '甜'],
      ambience: ['lively', 'group_friendly'],
      group: 3, wait: 15, form: 'stirfry', removable: ['cilantro', 'garlic']
    },
    leaves: [
      { key: 'benbang', name: '本帮菜（红烧肉·腌笃鲜）', detail: '浓油赤酱，上海本地的家常与馆子', signature: ['红烧肉', '腌笃鲜', '油爆虾', '麻酱拌面'], aliases: ['本帮菜', '上海菜', '红烧肉', '腌笃鲜'], subgroup: '沪', price: [60, 110], duration: 85, group: 4, contains: ['pork'] },
      { key: 'hangbang', name: '杭帮菜（东坡肉·牛肉羹）', detail: '西湖醋鱼、龙井虾仁，偏清淡带甜', signature: ['西湖醋鱼', '龙井虾仁', '东坡肉', '宋嫂鱼羹'], aliases: ['杭帮菜', '杭州菜', '西湖醋鱼', '龙井虾仁'], subgroup: '浙', price: [60, 110], duration: 85, group: 4, flavor: ['鲜', '甜', '清淡'], contains: ['seafood', 'pork'] },
      { key: 'huaiyang', name: '淮扬菜（狮子头·干丝）', detail: '狮子头、文思豆腐、大煮干丝，刀工见长', signature: ['蟹粉狮子头', '文思豆腐', '大煮干丝'], aliases: ['淮扬菜', '扬州菜', '狮子头', '文思豆腐'], subgroup: '苏', price: [70, 130], duration: 90, group: 4, flavor: ['鲜', '清淡'] },
      { key: 'suxi', name: '苏锡菜（松鼠鳜鱼·无锡排骨）', detail: '松鼠鳜鱼、无锡排骨，苏南偏甜', signature: ['松鼠鳜鱼', '无锡酱排骨', '响油鳝糊'], aliases: ['苏锡菜', '无锡菜', '松鼠鳜鱼', '无锡排骨'], subgroup: '苏', price: [60, 110], duration: 85, group: 3, flavor: ['甜', '鲜'], contains: ['seafood', 'pork'] },
      { key: 'nanjing', name: '南京菜（烤鸭·盐水鸭）', detail: '盐水鸭、金陵烤鸭、鸭血粉丝', signature: ['盐水鸭', '金陵烤鸭', '鸭血粉丝汤'], aliases: ['南京菜', '金陵菜', '盐水鸭', '鸭血粉丝'], subgroup: '苏', price: [50, 90], duration: 80, group: 3, contains: ['poultry', 'pork'] },
      { key: 'ningbo', name: '宁波海鲜', detail: '咸鲜海味，红膏炝蟹、雪菜黄鱼', signature: ['雪菜黄鱼', '红膏炝蟹', '葱油海瓜子'], aliases: ['宁波菜', '宁波海鲜', '甬帮菜'], subgroup: '浙', price: [70, 130], duration: 90, group: 4, contains: ['seafood', 'shellfish'], flavor: ['鲜', '咸鲜'] },
      { key: 'shaoxing', name: '绍兴菜（醉鸡·梅干菜扣肉）', detail: '醉鸡、霉干菜扣肉，黄酒入馔', signature: ['醉鸡', '霉干菜扣肉', '糟溜鱼片'], aliases: ['绍兴菜', '醉鸡', '霉干菜扣肉'], subgroup: '浙', price: [50, 90], duration: 85, group: 3, contains: ['pork', 'poultry'] },
      { key: 'jiangnan_sifang', name: '江南私房菜', detail: '小馆子式江南菜，安静出片', signature: ['私房红烧肉', '时令江鲜', '桂花糖藕'], aliases: ['私房菜', '江南菜', '江南私房'], subgroup: '苏', price: [70, 140], duration: 95, group: 4, ambience: ['quiet', 'private_room', 'photogenic'], flavor: ['鲜', '清淡'], disabled: true },
    ]
  },

  /* ================= 6. 京鲁豫晋 ================= */
  {
    id: 'jinglu',
    name: '京鲁豫晋',
    family: 'cn',
    aliases: ['京菜', '北京菜', '鲁菜', '山东菜', '豫菜', '河南菜', '晋菜', '山西菜'],
    defaults: {
      spice: 1, spiceAdj: 1, numb: 0, oil: 3,
      price: [50, 100], scene: ['lunch', 'dinner'],
      flavor: ['咸鲜', '酱香'],
      ambience: ['lively', 'group_friendly'],
      group: 4, wait: 15, form: 'stirfry', removable: ['cilantro']
    },
    leaves: [
      { key: 'kaoya', name: '北京烤鸭', detail: '果木烤制，配荷叶饼、甜面酱、葱丝', signature: ['挂炉烤鸭', '鸭架汤', '芥末鸭掌'], aliases: ['烤鸭', '北京烤鸭', '片鸭', '果木烤鸭'], subgroup: '京', price: [80, 150], duration: 95, group: 5, contains: ['poultry', 'gluten'] },
      { key: 'jingwei', name: '京味菜（京酱肉丝·爆肚）', detail: '京酱肉丝、爆肚、炒肝，配芝麻烧饼', signature: ['京酱肉丝', '爆肚', '炸酱面', '炒肝'], aliases: ['京味菜', '京菜馆', '京酱肉丝', '爆肚'], subgroup: '京', price: [40, 80], duration: 75, group: 3, contains: ['pork', 'offal'], remark: '品类名带上耳熟能详的菜，原名"京味菜"太抽象' },
      { key: 'lucai', name: '鲁菜（葱烧海参·九转大肠）', detail: '葱烧海参、九转大肠、糖醋鲤鱼，重火功', signature: ['葱烧海参', '九转大肠', '糖醋鲤鱼'], aliases: ['鲁菜', '山东菜', '葱烧海参', '九转大肠'], subgroup: '鲁', price: [70, 130], duration: 95, group: 4, contains: ['seafood', 'offal', 'pork', 'onion'] },
      { key: 'yucai', name: '豫菜（鲤鱼焙面·道口烧鸡）', detail: '洛阳水席、鲤鱼焙面、道口烧鸡', signature: ['鲤鱼焙面', '道口烧鸡', '洛阳水席'], aliases: ['豫菜', '河南菜', '洛阳水席'], subgroup: '豫', price: [50, 100], duration: 90, group: 4, contains: ['pork', 'poultry'] },
      { key: 'jincai', name: '晋菜（过油肉·莜面窝窝）', detail: '过油肉、莜面栲栳栳、平遥牛肉', signature: ['过油肉', '莜面窝窝', '平遥牛肉'], aliases: ['晋菜', '山西菜', '过油肉', '莜面'], subgroup: '晋', price: [45, 85], duration: 85, group: 3, contains: ['pork', 'beef'] }
    ]
  },

  /* ================= 7. 东北 ================= */
  {
    id: 'dongbei',
    name: '东北',
    family: 'cn',
    aliases: ['东北菜', '关东菜', '辽宁菜', '吉林菜', '黑龙江菜'],
    defaults: {
      spice: 1, spiceAdj: 1, numb: 0, oil: 3,
      price: [50, 95], scene: ['lunch', 'dinner'],
      flavor: ['咸鲜', '酱香', '酸甜'],
      ambience: ['lively', 'group_friendly'],
      group: 5, wait: 15, form: 'stirfry', removable: ['cilantro']
    },
    leaves: [
      { key: 'guobaorou', name: '锅包肉', detail: '酸甜脆壳，另有番茄汁版', signature: ['锅包肉', '地三鲜', '小鸡炖蘑菇'], aliases: ['锅包肉', '东北菜', '地三鲜', '小鸡炖蘑菇'], price: [50, 90], duration: 85, contains: ['pork', 'gluten'] },
      { key: 'tieguodun', name: '铁锅炖', detail: '铁锅炖大鹅、炖鱼贴饼子，围锅吃', signature: ['铁锅炖大鹅', '铁锅炖鱼', '贴饼子'], aliases: ['铁锅炖', '铁锅炖大鹅', '贴饼子'], price: [70, 120], duration: 110, group: 5, contains: ['poultry', 'pork'] },
      { key: 'shazhucai', name: '杀猪菜', detail: '酸菜白肉血肠，冬天暖身', signature: ['酸菜白肉', '血肠', '汆白肉'], aliases: ['杀猪菜', '酸菜白肉', '血肠'], price: [55, 100], duration: 95, group: 4, contains: ['pork', 'offal'] },
      { key: 'jiang_dagu', name: '酱骨架', detail: '东北骨头馆，大骨配啤酒', signature: ['酱骨架', '酱大骨', '手把肉'], aliases: ['酱骨架', '酱大骨', '骨头馆'], price: [60, 110], duration: 100, group: 5, contains: ['pork'] },
      { key: 'dongbei_liangcai', name: '东北大拉皮', detail: '拉皮拌黄瓜，开胃凉菜', signature: ['大拉皮', '拍黄瓜', '东北乱炖'], aliases: ['大拉皮', '东北凉菜', '拍黄瓜'], price: [20, 40], duration: 40, group: 3, role: 'snack', contains: ['peanut'] }
    ]
  },

  /* ================= 8. 西北·新疆 ================= */
  {
    id: 'xibei',
    name: '西北·新疆',
    family: 'cn',
    aliases: ['西北菜', '新疆菜', '陕西菜', '秦菜', '甘肃菜', '宁夏菜', '青海菜'],
    defaults: {
      spice: 2, spiceAdj: 1, numb: 0, oil: 3,
      price: [50, 90], scene: ['lunch', 'dinner'],
      flavor: ['咸鲜', '香料'],
      ambience: ['lively', 'group_friendly'],
      group: 4, wait: 15, form: 'stirfry', removable: ['cilantro']
    },
    leaves: [
      { key: 'xinjiang_cai', name: '新疆菜（大盘鸡·手抓饭）', detail: '大盘鸡、手抓饭、烤包子，孜然味重', signature: ['大盘鸡', '手抓饭', '烤包子', '馕包肉'], aliases: ['新疆菜', '大盘鸡', '手抓饭', '烤包子', '拉条子'], subgroup: '新疆', price: [60, 110], duration: 90, group: 5, contains: ['lamb', 'poultry', 'gluten'], flavor: ['咸鲜', '香料'] },
      { key: 'xibei_yangrou', name: '手抓羊肉/羊排', detail: '手抓羊肉、烤羊排、羊杂碎，大块吃肉', signature: ['手抓羊肉', '烤羊排', '羊杂碎'], aliases: ['手抓羊肉', '烤羊排', '羊杂', '西北羊肉'], subgroup: '西北', price: [70, 130], duration: 100, group: 5, contains: ['lamb', 'offal'] },
      { key: 'shaanxi_cai', name: '陕西菜（葫芦鸡·水盆羊肉）', detail: '葫芦鸡、水盆羊肉、粉蒸肉', signature: ['葫芦鸡', '水盆羊肉', '粉蒸肉'], aliases: ['陕西菜', '秦菜', '葫芦鸡', '水盆羊肉'], subgroup: '陕西', price: [45, 85], duration: 85, group: 3, contains: ['poultry', 'lamb'] },
      { key: 'qingzhen', name: '清真菜', detail: '手抓羊肉、烩羊杂，明确清真认证', signature: ['手抓羊肉', '烩羊杂', '羊肉面'], aliases: ['清真', '清真餐厅', '清真菜'], subgroup: '西北', price: [50, 90], duration: 85, group: 3, diet: ['halal_ok'], contains: ['lamb', 'beef'], disabled: true },
    ]
  },

  /* ================= 9. 云贵桂 ================= */
  {
    id: 'yungui',
    name: '云贵桂',
    family: 'cn',
    aliases: ['云南菜', '滇菜', '贵州菜', '黔菜', '广西菜', '桂菜'],
    defaults: {
      spice: 3, spiceAdj: 1, numb: 1, oil: 2,
      price: [45, 90], scene: ['lunch', 'dinner'],
      flavor: ['酸', '香料', '鲜辣'],
      ambience: ['lively', 'photogenic'],
      group: 3, wait: 15, form: 'stirfry', removable: ['cilantro', 'garlic']
    },
    leaves: [
      { key: 'yunnan_cai', name: '云南菜（油焖鸡·野生菌）', detail: '综合云南菜馆，菌子、乳扇、酸腌菜', signature: ['炒乳扇', '酸腌菜炒肉', '凉米线', '野生菌'], aliases: ['云南菜', '滇菜'], subgroup: '云南', price: [60, 110], duration: 90, group: 4, flavor: ['鲜', '酸', '香料'], contains: ['poultry'] },
      { key: 'tongguo_fan', name: '铜锅饭', detail: '铜锅油焖鸡配米饭，汤汁拌饭最香，商场常见', signature: ['铜锅油焖鸡', '铜锅饭', '酸汤猪脚'], aliases: ['铜锅油焖鸡', '云南铜锅饭'], subgroup: '云南', price: [60, 100], duration: 85, group: 4, contains: ['poultry', 'pork'], thumb: true },
      { key: 'qiguo_ji', name: '汽锅鸡', detail: '陶锅蒸汽凝成汤，不加水，清淡滋补', signature: ['汽锅鸡', '三七汽锅鸡', '菌菇汽锅鸡'], aliases: ['汽锅鸡'], subgroup: '云南', spice: 0, price: [70, 120], duration: 95, group: 3, flavor: ['鲜', '清淡'], contains: ['poultry'] },
      { key: 'dai_wei', name: '傣味（舂鸡脚·香茅烤鱼）', detail: '舂鸡脚、香茅烤鱼、菠萝饭，酸辣带香茅', signature: ['舂鸡脚', '香茅烤鱼', '菠萝饭'], aliases: ['傣味', '傣族菜', '舂鸡脚', '香茅烤鱼'], subgroup: '云南', price: [50, 90], duration: 85, group: 4, spice: 4, contains: ['seafood', 'shellfish', 'poultry'] },
      { key: 'guizhou_cai', name: '贵州菜（糟辣椒炒饭）', detail: '辣子鸡、折耳根炒腊肉，酸香突出', signature: ['辣子鸡', '折耳根炒腊肉', '糟辣椒炒饭'], aliases: ['贵州菜', '黔菜', '折耳根'], subgroup: '贵州', price: [55, 100], duration: 90, group: 4, contains: ['seafood', 'pork'] },
      { key: 'laoguo', name: '烙锅', detail: '平底锅边烙边吃，洋芋粑、豆腐、五花肉', signature: ['洋芋粑', '烙锅豆腐', '蘸水'], aliases: ['贵州烙锅', '烙锅'], subgroup: '贵州', price: [50, 90], duration: 100, group: 5, contains: ['pork'], thumb: true },
      { key: 'suantang_yu', name: '酸汤鱼', detail: '凯里红酸汤煮鱼，酸香开胃', signature: ['凯里酸汤鱼', '酸汤牛肉'], aliases: ['酸汤鱼', '凯里酸汤鱼'], subgroup: '贵州', price: [65, 110], duration: 95, group: 4, contains: ['seafood'] },
      { key: 'guilin_cai', name: '桂菜（啤酒鱼·荔浦芋扣肉）', detail: '啤酒鱼、荔浦芋扣肉、酸笋鸭', signature: ['阳朔啤酒鱼', '荔浦芋扣肉', '酸笋鸭'], aliases: ['桂菜', '广西菜', '啤酒鱼'], subgroup: '广西', price: [50, 95], duration: 85, group: 3, contains: ['seafood', 'pork'] }
    ]
  },

  /* ================= 10. 闽台琼 ================= */
  {
    id: 'min',
    name: '闽台琼',
    family: 'cn',
    aliases: ['闽菜', '福建菜', '福州菜', '闽南菜', '台湾菜', '海南菜', '琼菜'],
    defaults: {
      spice: 0, spiceAdj: 1, numb: 0, oil: 2,
      price: [60, 120], scene: ['lunch', 'dinner'],
      flavor: ['鲜', '清淡'],
      ambience: ['lively', 'group_friendly'],
      group: 3, wait: 15, form: 'stirfry', removable: ['cilantro', 'garlic']
    },
    leaves: [
      { key: 'mincai', name: '闽菜（佛跳墙·荔枝肉）', detail: '佛跳墙、荔枝肉、红糟菜，善用汤与酸甜', signature: ['佛跳墙', '荔枝肉', '红糟鱼'], aliases: ['闽菜', '福建菜', '福州菜', '佛跳墙', '荔枝肉'], subgroup: '闽', price: [80, 200], duration: 95, group: 3, ambience: ['quiet', 'private_room'], contains: ['seafood', 'shellfish', 'pork'] },
      { key: 'minnan_cai', name: '闽南菜（海蛎煎·土笋冻）', detail: '海蛎煎、土笋冻，沙茶与五香', signature: ['海蛎煎', '土笋冻', '五香卷'], aliases: ['闽南菜', '厦门菜', '泉州菜', '海蛎煎'], subgroup: '闽', price: [50, 95], duration: 85, group: 3, contains: ['seafood', 'shellfish', 'pork'] },
      { key: 'jiangmu_ya', name: '姜母鸭', detail: '整只老鸭与老姜砂锅慢炖，暖身', signature: ['姜母鸭', '麻油面线'], aliases: ['姜母鸭', '姜母鸭店'], subgroup: '闽', price: [60, 110], duration: 95, group: 4, contains: ['poultry'] },
      { key: 'taiwan_cai', name: '台湾菜（三杯鸡·麻油鸡）', detail: '三杯鸡、麻油鸡、樱花虾炒饭', signature: ['三杯鸡', '麻油鸡', '樱花虾炒饭'], aliases: ['台湾菜', '台式料理', '麻油鸡'], subgroup: '台', price: [50, 90], duration: 80, group: 3, contains: ['poultry', 'pork'] },
      { key: 'luroufan', name: '卤肉饭', detail: '卤汁浇饭，配卤蛋与酸菜，台式小店', signature: ['卤肉饭', '爌肉饭', '卤蛋'], aliases: ['卤肉饭', '台湾卤肉饭'], subgroup: '台', price: [15, 35], scene: ['quick', 'lunch', 'dinner'], duration: 35, group: 2, form: 'rice', contains: ['pork', 'gluten'], remark: '从简餐·小吃移到台湾' },
      { key: 'hainan_cai', name: '海南菜（文昌鸡·和乐蟹）', detail: '文昌鸡、和乐蟹、海南粉', signature: ['文昌鸡', '和乐蟹', '海南粉'], aliases: ['海南菜', '琼菜', '文昌鸡', '和乐蟹'], subgroup: '琼', price: [55, 100], duration: 85, group: 4, contains: ['poultry', 'seafood'] }
    ]
  },

  /* ================= 11. 徽菜 ================= */
  {
    id: 'hui',
    name: '徽菜',
    family: 'cn',
    aliases: ['徽菜', '安徽菜', '徽州菜'],
    defaults: {
      spice: 1, spiceAdj: 1, numb: 0, oil: 3,
      price: [55, 100], scene: ['lunch', 'dinner'],
      flavor: ['咸鲜', '酱香'],
      ambience: ['lively', 'group_friendly'],
      group: 4, wait: 15, form: 'stirfry', removable: ['cilantro']
    },
    leaves: [
      { key: 'chou_guiyu', name: '臭鳜鱼', detail: '徽菜招牌，发酵腌鲜，闻臭吃香', signature: ['臭鳜鱼', '毛豆腐'], aliases: ['臭鳜鱼', '臭桂鱼'], price: [70, 130], duration: 95, group: 4, contains: ['seafood'] },
      { key: 'mao_doufu', name: '徽州毛豆腐', detail: '长毛豆腐煎制，蘸辣酱', signature: ['毛豆腐', '徽州烧饼'], aliases: ['毛豆腐', '徽州毛豆腐'], price: [30, 60], duration: 60, group: 2, role: 'snack', diet: ['vegetarian_ok'] },
      { key: 'yipinguo', name: '一品锅', detail: '层层码放慢炖，适合多人围桌', signature: ['胡适一品锅', '一品锅'], aliases: ['一品锅', '胡适一品锅'], price: [80, 140], duration: 110, group: 5, contains: ['pork', 'poultry'] },
      { key: 'daobanxiang', name: '刀板香（咸肉蒸笋）', detail: '咸肉蒸笋或蒸豆腐，咸香下饭', signature: ['刀板香', '咸肉蒸笋'], aliases: ['刀板香', '咸肉蒸笋'], price: [50, 90], duration: 85, group: 3, contains: ['pork'] }
    ]
  },

  /* ================= 12. 火锅 ================= */
  {
    id: 'hotpot',
    name: '火锅',
    family: 'cn',
    aliases: ['火锅', '涮锅', '锅子', '打边炉', '火锅店'],
    defaults: {
      spice: 1, spiceAdj: 2, numb: 0, numbAdj: 2, oil: 3,
      price: [70, 120], scene: ['dinner'], duration: 100,
      flavor: ['咸鲜', '鲜'],
      ambience: ['lively', 'group_friendly'],
      group: 5, wait: 25, form: 'hotpot',
      diet: ['vegetarian_ok'], removable: []
    },
    leaves: [
      { key: 'chuanyu_niuyou', name: '川渝火锅', detail: '牛油麻辣锅底，九宫格或鸳鸯可选', signature: ['毛肚', '鸭肠', '黄喉', '肥牛'], aliases: ['麻辣火锅', '牛油火锅', '九宫格', '重庆火锅', '川味火锅', '老火锅'], subgroup: '川渝系', region: 'chuanyu', spice: 5, numb: 3, price: [70, 130], wait: 35 },
      { key: 'yuanyangguo', name: '鸳鸯锅', detail: '一半红汤一半清汤，辣与不辣同桌', signature: ['红汤锅底', '清汤锅底', '毛肚'], aliases: ['鸳鸯锅', '半辣锅', '双拼锅'], subgroup: '川渝系', region: 'chuanyu', spice: 3, numb: 2, wait: 30 },
      { key: 'chuanchuan', name: '串串香', detail: '竹签串食材下锅，按签计价，比火锅便宜', signature: ['牛肉串', '土豆片', '脑花'], aliases: ['串串', '串串香', '冷锅串串'], subgroup: '川渝系', region: 'chuanyu', spice: 5, spiceAdj: 1, numb: 2, price: [40, 80], duration: 90, wait: 20 },
      { key: 'yu_huoguo', name: '鱼火锅', detail: '冷锅鱼、酸菜鱼锅，先吃鱼后涮菜', signature: ['冷锅鱼', '酸菜鱼锅'], aliases: ['鱼火锅', '冷锅鱼', '酸菜鱼火锅'], subgroup: '川渝系', region: 'chuanyu', spice: 3, price: [65, 110], contains: ['seafood'] },
      { key: 'chaoshan_niurou', name: '潮汕牛肉火锅', detail: '清汤锅底，现切吊龙、匙柄、五花趾', signature: ['吊龙', '匙柄', '牛筋丸', '沙茶酱'], aliases: ['潮汕牛肉', '牛肉火锅', '潮汕火锅', '吊龙', '匙柄', '五花趾', '沙茶酱'], subgroup: '粤系', region: 'yuegang', spice: 0, price: [80, 140], contains: ['beef', 'offal'] },
      { key: 'yezi_ji', name: '椰子鸡火锅', detail: '文昌鸡配椰青锅底，清甜不辣', signature: ['文昌鸡', '椰青汤', '椰子饭'], aliases: ['椰子鸡', '椰子鸡火锅'], subgroup: '粤系', region: 'yuegang', spice: 0, price: [80, 130], contains: ['poultry'], flavor: ['鲜', '甜', '清淡'] },
      { key: 'zhuduji', name: '猪肚鸡', detail: '胡椒猪肚鸡煲，汤浓暖胃，先喝汤后涮菜', signature: ['胡椒猪肚鸡', '猪肚'], aliases: ['猪肚鸡', '胡椒猪肚鸡'], subgroup: '粤系', region: 'yuegang', spice: 1, price: [70, 120], contains: ['pork', 'offal'], flavor: ['鲜', '清淡'] },
      { key: 'zhoudi', name: '粥底火锅', detail: '毋米粥打底，涮海鲜牛肉，最后喝粥', signature: ['毋米粥', '海鲜涮品'], aliases: ['粥底火锅', '毋米粥', '顺德火锅'], subgroup: '粤系', region: 'yuegang', spice: 0, price: [80, 140], contains: ['seafood', 'beef'] },
      { key: 'dabiandu', name: '打边炉', detail: '港式清汤锅，涮海鲜与时蔬', signature: ['海鲜', '手打鱼蛋', '沙茶'], aliases: ['打边炉', '港式火锅'], subgroup: '粤系', region: 'yuegang', spice: 0, price: [80, 140], contains: ['seafood', 'beef'] },
      { key: 'tongguo', name: '老北京铜锅涮肉', detail: '清水铜锅配手切羊肉，蘸麻酱', signature: ['手切羊肉', '麻酱', '糖蒜'], aliases: ['铜锅涮肉', '涮羊肉', '老北京火锅', '铜锅'], subgroup: '北方系', region: 'jinglu', spice: 0, price: [80, 140], contains: ['lamb', 'beef'] },
      { key: 'yangxiezi', name: '羊蝎子', detail: '羊脊骨火锅，啃骨吸髓，冬天最受欢迎', signature: ['羊蝎子', '羊尾'], aliases: ['羊蝎子', '羊蝎子火锅'], subgroup: '北方系', region: 'jinglu', spice: 2, spiceAdj: 1, price: [70, 120], contains: ['lamb', 'offal'] },
      { key: 'niuyang_huoguo', name: '牛羊肉火锅', detail: '清汤或番茄锅，主打牛羊肉卷', signature: ['羊肉卷', '牛肉卷'], aliases: ['牛羊肉火锅', '羊肉火锅'], subgroup: '北方系', region: 'xibei', spice: 0, price: [75, 130], contains: ['beef', 'lamb'] },
      { key: 'suantang_huoguo', name: '贵州酸汤火锅', detail: '红酸汤或白酸汤打底，酸香开胃', signature: ['酸汤锅底', '折耳根'], aliases: ['酸汤火锅', '酸汤锅'], subgroup: '西南系', region: 'yungui', spice: 3, price: [60, 110] },
      { key: 'junzi_guo', name: '云南菌子锅', detail: '野生菌煮锅，汤鲜，需煮透', signature: ['松茸', '牛肝菌', '鸡枞'], aliases: ['菌子锅', '菌汤锅', '野生菌火锅'], subgroup: '西南系', region: 'yungui', spice: 1, price: [80, 150] },
      { key: 'fanqie_guo', name: '番茄锅', detail: '番茄打底，酸甜不辣，不吃辣时首选', signature: ['番茄锅底', '番茄牛肉'], aliases: ['番茄锅', '番茄火锅', '清汤锅'], subgroup: '其他', spice: 0, price: [70, 120], flavor: ['酸', '鲜', '清淡'] },
      { key: 'haixian_huoguo', name: '海鲜火锅', detail: '海鲜锅底，主打生蚝、虾蟹、贝类', signature: ['生蚝', '虾蟹', '扇贝'], aliases: ['海鲜火锅', '海鲜锅'], subgroup: '其他', spice: 0, price: [100, 180], contains: ['seafood', 'shellfish'] },
      { key: 'zizhu_huoguo', name: '自助火锅', detail: '固定价位不限量，适合人多', signature: ['自助涮品', '小料台'], aliases: ['自助火锅', '自助餐火锅'], subgroup: '其他', spice: 2, price: [60, 100] },
      { key: 'sukiyaki', name: '寿喜锅', detail: '甜咸酱油锅底，蘸生鸡蛋，配牛肉', signature: ['和牛', '生鸡蛋', '雪花牛肉'], aliases: ['寿喜锅', '寿喜烧', 'sukiyaki'], subgroup: '日韩系', region: 'japanese', spice: 0, price: [110, 190], contains: ['beef', 'egg'] },
      { key: 'shabu', name: '日式涮涮锅', detail: '一人一锅，清汤蘸芝麻酱', signature: ['牛肉', '芝麻酱'], aliases: ['涮涮锅', 'shabu', '日式火锅'], subgroup: '日韩系', region: 'japanese', spice: 0, price: [100, 180], contains: ['beef', 'pork'] },
      { key: 'budui_guo', name: '部队锅', detail: '泡菜、午餐肉、芝士、年糕同锅煮', signature: ['午餐肉', '芝士年糕', '泡菜'], aliases: ['部队锅', '部队火锅'], subgroup: '日韩系', region: 'korean', spice: 2, price: [70, 120], contains: ['pork', 'gluten', 'dairy'] },
      { key: 'sundubu', name: '豆腐锅', detail: '嫩豆腐汤锅，配海鲜或牛肉，微辣', signature: ['嫩豆腐', '海鲜豆腐锅'], aliases: ['豆腐锅', '嫩豆腐汤'], subgroup: '日韩系', region: 'korean', spice: 2, price: [40, 70], contains: ['seafood', 'egg'], disabled: true, remark: '与部队锅/大酱汤重合，留档' }
    ]
  },

  /* ================= 13. 烧烤·烤肉 ================= */
  {
    id: 'bbq',
    name: '烧烤·烤肉',
    family: 'cn',
    aliases: ['烧烤', '烤肉', '烤串', '撸串', '夜宵'],
    defaults: {
      spice: 2, spiceAdj: 1, numb: 0, oil: 4,
      price: [60, 110], scene: ['dinner', 'supper'], duration: 100,
      flavor: ['咸鲜', '香料', '重口'],
      ambience: ['lively', 'outdoor', 'group_friendly'],
      group: 4, wait: 20, form: 'bbq', removable: []
    },
    leaves: [
      { key: 'dongbei_kaochuan', name: '东北烤串', detail: '炭火直烤，腰子、板筋、烤馒头片', signature: ['烤腰子', '板筋', '烤馒头片'], aliases: ['东北烧烤', '烤串', '撸串', '烧烤'], subgroup: '中式', region: 'dongbei', price: [50, 90], group: 5, contains: ['lamb', 'beef', 'pork'] },
      { key: 'xinjiang_kao', name: '新疆烤肉', detail: '羊肉串、烤羊腿、烤包子', signature: ['羊肉串', '烤羊腿', '烤包子'], aliases: ['羊肉串', '烤羊肉串', '烤羊腿'], subgroup: '中式', region: 'xibei', group: 5, contains: ['lamb'] },
      { key: 'kao_yu', name: '烤鱼', detail: '蒜香、番茄、豆豉、藤椒多种做法，可点完全不辣', signature: ['豆豉烤鱼', '蒜香烤鱼', '藤椒烤鱼'], aliases: ['烤鱼', '万州烤鱼', '江边烤鱼'], subgroup: '中式', region: 'chuanyu', spice: 3, spiceAdj: 2, price: [60, 100], group: 4, contains: ['seafood'] },
      { key: 'dapaidang', name: '大排档夜宵', detail: '炒粉炒面配啤酒，凌晨也开', signature: ['炒花甲', '炒粉', '冰啤酒'], aliases: ['大排档', '宵夜', '夜市'], subgroup: '中式', price: [60, 120], duration: 110, group: 5, contains: ['seafood', 'shellfish', 'pork'] },
      { key: 'kao_sheng', name: '烤生蚝', detail: '蒜蓉烤生蚝，配冰啤', signature: ['蒜蓉生蚝', '烤扇贝'], aliases: ['烤生蚝', '生蚝', '海鲜烧烤'], subgroup: '中式', price: [60, 110], group: 3, contains: ['seafood', 'shellfish'] },
      { key: 'shaokao_zizhu', name: '烧烤自助', detail: '固定价位自己烤，适合学生聚会', signature: ['自助烤炉', '牛肉串'], aliases: ['烧烤自助', '自助烧烤'], subgroup: '中式', price: [70, 130], group: 5, contains: ['beef', 'lamb', 'pork'] },
      { key: 'shaokao_jiu', name: '烧烤小酒馆', detail: '精酿配串，可久坐聊天', signature: ['精酿啤酒', '烤串拼盘'], aliases: ['小酒馆', '精酿', '酒馆'], subgroup: '中式', price: [80, 150], ambience: ['lively', 'private_room'], group: 4, contains: ['gluten'] },
      { key: 'zhachuan', name: '炸串', detail: '油炸串串，刷酱撒料，边走边吃', signature: ['炸鸡架', '炸豆皮'], aliases: ['炸串', '炸物'], subgroup: '中式', price: [30, 60], scene: ['supper', 'lunch'], duration: 60, group: 2, role: 'snack', contains: ['gluten', 'pork'] },
      { key: 'hanshi_kaorou', name: '韩式烤肉', detail: '厚切五花、生菜包肉、小菜无限续', signature: ['厚切五花', '生菜包肉', '泡菜'], aliases: ['韩式烤肉', '韩式烧烤', '五花肉'], subgroup: '日韩', region: 'korean', spice: 1, price: [90, 160], group: 5, contains: ['pork', 'beef'] },
      { key: 'yakiniku', name: '日式烧肉', detail: '和牛、牛舌，酱烤或盐烤，按克计价', signature: ['和牛', '牛舌', '横膈膜'], aliases: ['日式烧肉', '和牛', '烧肉'], subgroup: '日韩', region: 'japanese', spice: 0, price: [120, 220], group: 5, contains: ['beef'] },
      { key: 'tieban', name: '铁板烧', detail: '铁板上现煎，主厨表演式', signature: ['铁板牛肉', '铁板鱿鱼'], aliases: ['铁板烧'], subgroup: '日韩', region: 'japanese', spice: 0, price: [150, 300], group: 4, contains: ['beef', 'seafood'] },
      { key: 'us_bbq', name: '美式 BBQ', detail: '烟熏肋排、手撕猪肉，配啤酒', signature: ['烟熏肋排', '手撕猪肉'], aliases: ['美式烧烤', '美式bbq'], subgroup: '西式', region: 'western', spice: 0, price: [100, 200], group: 4, contains: ['pork', 'beef'] }
    ]
  },

  /* ================= 14. 日料 ================= */
  {
    id: 'japanese',
    name: '日料',
    family: 'jpkr',
    aliases: ['日本料理', '日式', '和食'],
    defaults: {
      spice: 0, spiceAdj: 0, numb: 0, oil: 1,
      price: [80, 160], scene: ['lunch', 'dinner'], duration: 80,
      flavor: ['鲜', '清淡', '咸鲜'],
      ambience: ['quiet', 'photogenic'],
      group: 3, wait: 20, form: 'rice', removable: []
    },
    leaves: [
      { key: 'sashimi', name: '刺身', detail: '三文鱼、金枪鱼、北极贝，纯生食', signature: ['三文鱼', '金枪鱼', '北极贝'], aliases: ['刺身', '生鱼片', '三文鱼'], price: [80, 180], contains: ['seafood', 'shellfish', 'raw'] },
      { key: 'sushi', name: '寿司', detail: '握寿司、卷物，可单点也可套餐', signature: ['三文鱼寿司', '鳗鱼寿司', '加州卷'], aliases: ['寿司', '回转寿司', '手卷'], price: [70, 150], contains: ['seafood', 'raw', 'gluten'] },
      { key: 'omakase', name: 'Omakase', detail: '主厨发办，按季节上菜，需预约', signature: ['主厨握寿司', '时令刺身'], aliases: ['omakase', '会席', '板前'], price: [300, 800], group: 1, wait: 10, duration: 120, ambience: ['quiet', 'private_room'], contains: ['seafood', 'raw'] },
      { key: 'izakaya', name: '居酒屋', detail: '串烧、刺身、清酒，可久坐聊天到深夜', signature: ['串烧', '刺身拼盘', '清酒'], aliases: ['居酒屋', '日式小酒馆'], price: [100, 180], scene: ['dinner', 'supper'], duration: 110, group: 4, contains: ['seafood', 'poultry'], ambience: ['lively'] },
      { key: 'ramen', name: '拉面', detail: '豚骨、味噌、酱油，配叉烧与溏心蛋', signature: ['豚骨拉面', '叉烧', '溏心蛋'], aliases: ['拉面', '豚骨拉面', '味噌拉面', '日式拉面'], price: [40, 70], scene: ['quick', 'lunch', 'supper'], duration: 40, group: 1, form: 'noodle', contains: ['pork', 'gluten', 'egg'] },
      { key: 'jp_curry', name: '日式咖喱', detail: '咖喱饭配炸猪排，香甜不辣', signature: ['咖喱猪排饭', '咖喱牛肉饭'], aliases: ['日式咖喱', '咖喱饭'], price: [35, 60], scene: ['quick', 'lunch'], duration: 40, group: 1, contains: ['pork', 'gluten'] },
      { key: 'tempura', name: '天妇罗', detail: '炸虾、炸蔬菜，蘸天汁', signature: ['炸虾天妇罗', '蔬菜天妇罗'], aliases: ['天妇罗', '炸虾'], price: [80, 140], group: 2, oil: 3, contains: ['seafood', 'gluten'] },
      { key: 'teishoku', name: '日式定食', detail: '主菜配味增汤、小菜、米饭，一人一份', signature: ['照烧鸡定食', '鳗鱼定食'], aliases: ['定食', '日式套餐', '日式便当'], price: [50, 90], duration: 55, group: 2, contains: ['seafood', 'pork'] },
      { key: 'oyakodon', name: '丼饭', detail: '亲子丼、牛肉饭、天丼，盖在饭上的一碗', signature: ['亲子丼', '牛肉饭', '鳗鱼饭'], aliases: ['丼饭', '亲子丼', '牛肉饭'], price: [35, 60], scene: ['quick', 'lunch'], duration: 35, group: 1, contains: ['poultry', 'egg', 'pork'] },
      { key: 'yakitori', name: '烧鸟', detail: '鸡肉串烧，酱烤或盐烤，按串点', signature: ['鸡皮', '鸡翅', '鸡软骨'], aliases: ['烧鸟', '烤鸡串', 'yakitori'], price: [100, 180], scene: ['supper', 'dinner'], group: 3, contains: ['poultry'], ambience: ['lively'] },
      { key: 'tonkatsu', name: '炸猪排', detail: '厚切猪排，配高丽菜丝与猪排酱', signature: ['厚切猪排', '猪排饭'], aliases: ['炸猪排', '猪排饭', 'tonkatsu'], price: [45, 80], duration: 50, group: 2, oil: 4, contains: ['pork', 'gluten', 'egg'] },
      { key: 'takoyaki', name: '章鱼烧', detail: '章鱼小丸子，街边小吃', signature: ['章鱼小丸子'], aliases: ['章鱼烧', '章鱼小丸子'], price: [15, 35], scene: ['supper', 'quick'], duration: 25, group: 1, role: 'snack', form: 'snack', contains: ['seafood', 'gluten', 'egg'] }
    ]
  },

  /* ================= 15. 韩料 ================= */
  {
    id: 'korean',
    name: '韩料',
    family: 'jpkr',
    aliases: ['韩国料理', '韩式', '韩国菜'],
    defaults: {
      spice: 2, spiceAdj: 1, numb: 0, oil: 2,
      price: [70, 130], scene: ['dinner'], duration: 90,
      flavor: ['咸鲜', '香辣', '酸'],
      ambience: ['lively', 'group_friendly'],
      group: 4, wait: 15, form: 'rice', removable: ['cilantro']
    },
    leaves: [
      { key: 'zhaji_pijiu', name: '韩式炸鸡', detail: '原味、辣酱、蜂蜜黄油，可堂食可外带', signature: ['原味炸鸡', '韩式辣酱炸鸡', '蜂蜜黄油'], aliases: ['韩式炸鸡', '炸鸡啤酒', '啤酒炸鸡'], spice: 1, price: [60, 110], scene: ['supper', 'dinner'], contains: ['poultry', 'gluten'], ambience: ['lively'], remark: '名字删掉啤酒' },
      { key: 'shiguo_banfan', name: '石锅拌饭', detail: '石锅底焦香，配辣酱自行拌开', signature: ['石锅拌饭', '牛肉拌饭'], aliases: ['石锅拌饭', '拌饭'], price: [35, 60], scene: ['lunch', 'quick'], duration: 45, group: 1, contains: ['beef', 'egg'] },
      { key: 'lengmian', name: '冷面', detail: '荞麦冷面配冰汤，夏天最爽', signature: ['荞麦冷面', '平壤冷面'], aliases: ['冷面', '韩式冷面'], spice: 1, price: [30, 55], scene: ['lunch', 'quick'], duration: 40, group: 1, form: 'noodle', contains: ['beef', 'egg', 'gluten'] },
      { key: 'canjitang', name: '参鸡汤', detail: '整鸡塞糯米人参炖煮，清淡滋补', signature: ['参鸡汤', '乌鸡汤'], aliases: ['参鸡汤', '人参鸡汤'], spice: 0, price: [60, 100], duration: 80, group: 2, flavor: ['清淡', '鲜'], contains: ['poultry'] },
      { key: 'dajiangtang', name: '大酱汤', detail: '豆酱煮豆腐蔬菜，配一碗米饭', signature: ['大酱汤', '牛肉大酱汤'], aliases: ['大酱汤', '韩式汤饭'], spice: 1, price: [35, 65], scene: ['lunch', 'dinner'], duration: 55, contains: ['soy', 'pork'] },
      { key: 'chaoniangao', name: '炒年糕', detail: '辣酱炒年糕，甜辣粘糯', signature: ['辣炒年糕', '芝士年糕'], aliases: ['炒年糕', '辣炒年糕'], price: [20, 40], scene: ['quick', 'supper'], duration: 30, group: 1, role: 'snack', form: 'snack', contains: ['gluten', 'egg'] },
      { key: 'zicaibaofan', name: '紫菜包饭', detail: '海苔卷饭，可带走', signature: ['金枪鱼紫菜包饭'], aliases: ['紫菜包饭', '김밥'], price: [20, 40], scene: ['quick', 'lunch'], duration: 25, group: 1, role: 'snack', form: 'snack', contains: ['seafood', 'egg', 'sesame'] }
    ]
  },

  /* ================= 16. 东南亚·南亚 ================= */
  {
    id: 'seasia',
    name: '东南亚·南亚',
    family: 'sea',
    aliases: ['东南亚菜', '南洋菜', '泰国菜', '越南菜', '马来菜', '印度菜'],
    defaults: {
      spice: 2, spiceAdj: 1, numb: 0, oil: 2,
      price: [70, 130], scene: ['lunch', 'dinner'], duration: 85,
      flavor: ['酸', '香料', '鲜'],
      ambience: ['lively', 'photogenic'],
      group: 3, wait: 15, form: 'stirfry', removable: ['cilantro']
    },
    leaves: [
      { key: 'thai', name: '泰餐', detail: '冬阴功、绿咖喱、芒果糯米饭，酸辣带香茅', signature: ['冬阴功汤', '绿咖喱', '芒果糯米饭', '菠萝饭'], aliases: ['泰餐', '泰国菜', '泰式', '冬阴功'], price: [70, 130], group: 4, spice: 2, contains: ['seafood', 'peanut'], flavor: ['酸', '香料', '鲜辣'] },
      { key: 'viet', name: '越南菜', detail: '生牛肉河粉、春卷、法棍三明治', signature: ['生牛肉河粉', '越南春卷', '法棍三明治'], aliases: ['越南菜', '越南粉', '河粉', 'pho'], price: [40, 80], scene: ['lunch', 'quick', 'dinner'], duration: 55, group: 2, flavor: ['清淡', '酸'], contains: ['beef', 'gluten'] },
      { key: 'hainan_chicken', name: '海南鸡饭', detail: '白切鸡配鸡油饭，清淡不辣', signature: ['海南鸡饭', '鸡油饭'], aliases: ['海南鸡饭', '鸡饭'], price: [40, 70], scene: ['lunch', 'quick'], duration: 45, group: 2, contains: ['poultry', 'garlic'] },
      { key: 'bakuteh', name: '肉骨茶', detail: '胡椒或药材炖排骨，配油条', signature: ['肉骨茶', '油条'], aliases: ['肉骨茶'], price: [50, 90], duration: 65, group: 3, contains: ['pork', 'garlic'] },
      { key: 'laksa', name: '叻沙（椰浆咖喱汤粉）', detail: '椰浆咖喱汤粉，浓香微辣', signature: ['叻沙', '咖喱面'], aliases: ['叻沙', 'laksa', '新加坡菜'], price: [45, 80], duration: 60, group: 2, spice: 2, form: 'noodle', contains: ['seafood', 'peanut', 'shellfish'] },
      { key: 'indian', name: '印度菜', detail: '黄油鸡、飞饼、咖喱，香料浓重', signature: ['黄油鸡', '飞饼', '玛莎拉咖喱'], aliases: ['印度菜', '印度咖喱', '飞饼', '黄油鸡'], spice: 2, price: [60, 110], duration: 80, group: 3, contains: ['dairy', 'gluten'], flavor: ['香料', '重口', '奶香'] },
      { key: 'indonesia', name: '印尼菜', detail: '炒饭、沙爹串、加多加多', signature: ['印尼炒饭', '沙爹串'], aliases: ['印尼菜', '沙爹'], price: [50, 90], duration: 80, group: 3, contains: ['peanut', 'poultry'], disabled: true, remark: '市面上没有专门做印尼菜的店，留档' }
    ]
  },

  /* ================= 17. 西式 ================= */
  {
    id: 'western',
    name: '西式',
    family: 'west',
    aliases: ['西餐', '欧美菜', '意餐', '法餐'],
    defaults: {
      spice: 0, spiceAdj: 0, numb: 0, oil: 2,
      price: [90, 180], scene: ['lunch', 'dinner'], duration: 85,
      flavor: ['咸鲜', '奶香'],
      ambience: ['quiet', 'photogenic'],
      group: 2, wait: 15, form: 'stirfry', removable: ['onion']
    },
    leaves: [
      { key: 'pasta', name: '意大利面', detail: '番茄、奶油、青酱，千层面亦属此类', signature: ['番茄意面', '奶油培根面', '千层面'], aliases: ['意面', '意大利面', 'pasta'], price: [60, 120], duration: 70, group: 2, contains: ['gluten', 'dairy'] },
      { key: 'pizza', name: '披萨', detail: '可切块共享，人多时最好分', signature: ['玛格丽特披萨', '榴莲披萨'], aliases: ['披萨', 'pizza', '比萨'], price: [60, 120], duration: 75, group: 4, contains: ['gluten', 'dairy'] },
      { key: 'burger', name: '汉堡', detail: '牛肉或鸡肉，配薯条可乐', signature: ['牛肉堡', '鸡腿堡', '薯条'], aliases: ['汉堡', 'burger'], price: [45, 80], scene: ['quick', 'lunch'], duration: 40, group: 1, contains: ['beef', 'gluten', 'dairy'] },
      { key: 'steak', name: '牛排', detail: '西式简餐，配沙拉与汤', signature: ['西冷牛排', '菲力牛排'], aliases: ['牛排', '西式简餐', '菲力', '西冷'], price: [120, 300], duration: 90, group: 2, contains: ['beef', 'dairy'] },
      { key: 'brunch', name: 'Brunch', detail: '班尼迪克蛋、松饼、全日早餐，周末上午', signature: ['班尼迪克蛋', '美式松饼'], aliases: ['brunch', '早午餐', '班尼迪克蛋'], price: [80, 150], scene: ['breakfast', 'lunch', 'teatime'], duration: 80, group: 2, contains: ['egg', 'dairy', 'gluten'], ambience: ['photogenic', 'quiet'] },
      { key: 'french', name: '法餐', detail: '多道式上菜，需预约，人均高', signature: ['油封鸭腿', '法式蜗牛'], aliases: ['法餐', '法国菜', 'bistro'], price: [300, 800], scene: ['dinner'], duration: 120, group: 1, wait: 20, ambience: ['quiet', 'private_room'], contains: ['dairy', 'gluten'] },
      { key: 'paella', name: '西班牙菜', detail: '海鲜饭、Tapas 小碟，适合分享', signature: ['海鲜饭', 'Tapas', '伊比利亚火腿'], aliases: ['海鲜饭', 'tapas', '西班牙菜'], price: [120, 250], duration: 100, group: 3, contains: ['seafood', 'shellfish'] },
      { key: 'taco', name: '墨西哥菜', detail: 'Taco、卷饼、玉米片，可自选辣度', signature: ['牛肉Taco', '玉米脆片'], aliases: ['taco', '塔可', '墨西哥卷', '墨西哥菜'], price: [50, 90], duration: 60, group: 3, contains: ['beef', 'gluten', 'dairy'] },
      { key: 'mediterranean', name: '地中海菜', detail: '鹰嘴豆泥、烤肉串、希腊沙拉', signature: ['鹰嘴豆泥', '希腊沙拉', '烤肉串'], aliases: ['地中海菜', '希腊菜', 'hummus'], price: [90, 160], duration: 80, group: 3, contains: ['dairy', 'gluten', 'sesame'], flavor: ['鲜', '酸', '香料'], disabled: true, remark: '市面上极少专门店，留档' }
    ]
  },

  /* ================= 18. 简餐·小吃 ================= */
  {
    id: 'jiancan',
    name: '简餐·小吃',
    family: 'light',
    aliases: ['简餐', '快餐', '小吃', '工作餐', '一人食'],
    defaults: {
      spice: 1, spiceAdj: 1, numb: 0, oil: 3,
      price: [20, 45], scene: ['lunch', 'quick'], duration: 30,
      flavor: ['咸鲜'],
      ambience: ['lively'],
      group: 1, wait: 8, form: 'snack', removable: ['cilantro']
    },
    leaves: [
      { key: 'mala_tang', name: '麻辣烫', detail: '自选食材称重，一人一锅，辣度可选', signature: ['自选麻辣烫', '麻酱蘸料'], subgroup: '川渝', region: 'chuanyu', spice: 4, spiceAdj: 2, numb: 2, price: [20, 40], scene: ['quick', 'lunch', 'supper'], duration: 35, diet: ['vegetarian_ok'], disabled: true },
      { key: 'mao_cai', name: '冒菜', detail: '一人食版火锅，汤底可要求不辣', signature: ['冒菜', '冒烤鸭'], subgroup: '川渝', region: 'chuanyu', spice: 4, spiceAdj: 2, numb: 2, price: [25, 45], scene: ['quick', 'lunch'], duration: 40, diet: ['vegetarian_ok'] },
      { key: 'chongqing_xiaomian', name: '重庆小面', detail: '红油麻辣，可要清汤版', signature: ['重庆小面', '豌杂面'], subgroup: '川渝', region: 'chuanyu', spice: 4, spiceAdj: 2, numb: 2, price: [12, 25], scene: ['quick', 'breakfast', 'lunch'], duration: 25, form: 'noodle', contains: ['gluten', 'pork'], disabled: true },
      { key: 'dandan_mian', name: '担担面', detail: '芝麻酱配红油，麻辣鲜香', signature: ['担担面'], subgroup: '川渝', region: 'chuanyu', spice: 3, spiceAdj: 1, numb: 2, price: [15, 28], scene: ['quick', 'lunch'], duration: 25, form: 'noodle', contains: ['gluten', 'peanut', 'pork'], disabled: true },
      { key: 'hongyou_chaoshou', name: '红油抄手', detail: '馄饨泡红油，可要不辣版', signature: ['红油抄手', '清汤抄手'], subgroup: '川渝', region: 'chuanyu', spice: 2, spiceAdj: 2, price: [15, 28], scene: ['quick', 'lunch'], duration: 25, form: 'noodle', contains: ['pork', 'gluten'], disabled: true },
      { key: 'changde_fen', name: '常德牛肉粉', detail: '湖南米粉，码子是关键', signature: ['牛肉粉', '码子粉'], subgroup: '湖南', region: 'xiang', spice: 2, spiceAdj: 1, price: [15, 30], scene: ['quick', 'breakfast', 'lunch'], duration: 25, form: 'noodle', contains: ['beef'], disabled: true },
      { key: 'nanchang_banfen', name: '南昌拌粉', detail: '配瓦罐汤，南昌人的早餐标配', signature: ['南昌拌粉', '瓦罐汤'], subgroup: '江西', region: 'gane', spice: 2, price: [12, 25], scene: ['breakfast', 'quick', 'lunch'], duration: 25, form: 'noodle', contains: ['peanut'], disabled: true },
      { key: 'wagan_tang', name: '瓦罐汤', detail: '炭火煨 6–12 小时，肉饼汤、排骨汤', signature: ['肉饼汤', '排骨汤'], subgroup: '江西', region: 'gane', spice: 0, price: [8, 20], scene: ['breakfast', 'quick', 'lunch'], duration: 20, role: 'snack', contains: ['pork'] },
      { key: 'reganmian', name: '热干面', detail: '芝麻酱拌面，武汉过早第一味', signature: ['热干面'], subgroup: '湖北', region: 'gane', spice: 1, price: [10, 20], scene: ['breakfast', 'quick'], duration: 20, form: 'noodle', contains: ['gluten', 'sesame', 'peanut'] },
      { key: 'niuroumian', name: '兰州牛肉面', detail: '一清二白三红四绿，拉面现拉', signature: ['牛肉面', '二细'], subgroup: '西北', region: 'xibei', price: [15, 30], scene: ['quick', 'breakfast', 'lunch'], duration: 30, form: 'noodle', contains: ['beef', 'gluten', 'cilantro'], disabled: true },
      { key: 'shaanxi_xiaochi', name: '陕西小吃（肉夹馍·凉皮）', detail: '肉夹馍、凉皮、油泼面、臊子面', signature: ['肉夹馍', '凉皮', '油泼面'], subgroup: '陕西', region: 'xibei', spice: 2, price: [15, 35], scene: ['quick', 'lunch'], duration: 35, form: 'noodle', contains: ['pork', 'gluten'] },
      { key: 'paomo', name: '羊肉泡馍', detail: '自己掰馍，浇羊肉汤', signature: ['羊肉泡馍'], subgroup: '陕西', region: 'xibei', price: [25, 45], scene: ['lunch', 'dinner'], duration: 50, form: 'noodle', contains: ['lamb', 'gluten'], disabled: true },
      { key: 'luosifen', name: '螺蛳粉', detail: '酸笋气味浓，爱的人极爱', signature: ['螺蛳粉', '酸笋'], subgroup: '广西', region: 'yungui', spice: 2, spiceAdj: 1, price: [15, 30], scene: ['quick', 'lunch', 'supper'], form: 'noodle', contains: ['shellfish', 'peanut'] },
      { key: 'guilin_mifen', name: '桂林米粉', detail: '卤菜粉，脆皮锅烧最受欢迎', signature: ['卤菜粉', '锅烧'], subgroup: '广西', region: 'yungui', price: [12, 25], scene: ['breakfast', 'quick', 'lunch'], duration: 25, form: 'noodle', contains: ['pork', 'peanut'] },
      { key: 'laoyou_fen', name: '老友粉', detail: '酸笋豆豉煮粉，南宁味', signature: ['老友粉'], subgroup: '广西', region: 'yungui', spice: 2, price: [15, 30], scene: ['quick', 'lunch'], form: 'noodle', contains: ['pork', 'shellfish'], disabled: true },
      { key: 'sushi_mian', name: '苏式汤面', detail: '红汤或白汤，浇头单点', signature: ['焖肉面', '奥灶面', '三虾面'], subgroup: '江苏', region: 'jiangzhe', price: [20, 40], scene: ['breakfast', 'quick', 'lunch'], form: 'noodle', contains: ['pork', 'gluten'] },
      { key: 'shengjian', name: '生煎小笼', detail: '底脆汁多，配醋与姜丝', signature: ['生煎包', '小笼包', '汤包'], subgroup: '上海', region: 'jiangzhe', price: [20, 40], scene: ['breakfast', 'quick', 'lunch'], duration: 35, contains: ['pork', 'gluten'] },
      { key: 'zhajiangmian', name: '炸酱面', detail: '黄酱炸肉丁拌手擀面', signature: ['炸酱面'], subgroup: '京', region: 'jinglu', price: [20, 40], scene: ['quick', 'lunch'], duration: 35, form: 'noodle', contains: ['pork', 'gluten', 'soy'], disabled: true },
      { key: 'luzhu', name: '卤煮', detail: '猪肠肺头卤煮火烧，重口宵夜', signature: ['卤煮火烧'], subgroup: '京', region: 'jinglu', price: [25, 45], scene: ['lunch', 'supper'], duration: 45, contains: ['pork', 'offal', 'gluten'] },
      { key: 'hulatang', name: '胡辣汤', detail: '河南早餐，胡椒辣不是辣椒辣', signature: ['胡辣汤'], subgroup: '河南', region: 'jinglu', spice: 1, price: [8, 18], scene: ['breakfast', 'quick'], duration: 20, role: 'snack', contains: ['beef', 'gluten'] },
      { key: 'shacha_mian', name: '沙茶面', detail: '厦门味，沙茶汤底加料自选', signature: ['沙茶面'], subgroup: '闽南', region: 'min', spice: 1, price: [20, 40], scene: ['quick', 'lunch'], form: 'noodle', contains: ['seafood', 'peanut'] },
      { key: 'chaoshan_kutiao', name: '潮汕粿条', detail: '牛肉粿条或猪杂粿条，汤粉合一', signature: ['牛肉粿条', '猪杂粿条'], subgroup: '潮汕', region: 'yuegang', price: [20, 40], scene: ['quick', 'lunch', 'supper'], form: 'noodle', contains: ['beef', 'pork'] },
      { key: 'zhujiao_fan', name: '猪脚饭', detail: '隆江猪脚饭，卤到软糯配酸菜', signature: ['隆江猪脚饭', '卤猪脚'], subgroup: '潮汕', region: 'yuegang', price: [18, 35], scene: ['quick', 'lunch', 'dinner'], duration: 30, form: 'rice', group: 2, contains: ['pork'], remark: '用户要求：猪脚单独放' },
      { key: 'gaifan', name: '盖饭', detail: '一荤两素自选', signature: ['一荤两素'], price: [18, 35], contains: ['pork'], disabled: true, remark: '不适合聚餐，留档' },
      { key: 'chaofan', name: '炒饭', detail: '蛋炒饭、扬州炒饭', signature: ['蛋炒饭', '扬州炒饭'], price: [18, 35], contains: ['egg', 'pork'], disabled: true, remark: '不适合聚餐，留档' },
      { key: 'huangmenji', name: '黄焖鸡', detail: '砂锅黄焖鸡配米饭', signature: ['黄焖鸡米饭'], spice: 2, price: [20, 35], contains: ['pork', 'gluten'], disabled: true, remark: '不适合聚餐，留档' },
      { key: 'shaxian', name: '沙县小吃', detail: '拌面、扁肉、蒸饺，便宜管饱', signature: ['拌面', '扁肉', '蒸饺'], price: [15, 30], contains: ['pork', 'peanut'], disabled: true, remark: '不适合聚餐，留档' },
      { key: 'mixian', name: '米线', detail: '砂锅米线、小锅米线', signature: ['砂锅米线'], price: [20, 40], form: 'noodle', contains: ['pork', 'poultry'], disabled: true, remark: '不适合聚餐，留档' },
      { key: 'gali_fan', name: '咖喱饭', detail: '咖喱鸡或咖喱牛，配白饭', signature: ['咖喱鸡饭'], price: [25, 45], form: 'rice', contains: ['pork', 'dairy'], disabled: true, remark: '不适合聚餐，留档' },
      { key: 'biandang', name: '便当', detail: '自选快餐盒饭，可堂食可带走', signature: ['自选盒饭'], price: [15, 35], form: 'rice', disabled: true, remark: '不适合聚餐，留档' },
      { key: 'sanmingzhi', name: '三明治贝果', detail: '冷食简餐，配咖啡或汤', signature: ['三明治', '贝果'], price: [20, 45], contains: ['gluten', 'dairy', 'pork'], disabled: true, remark: '不适合聚餐，留档' },
      { key: 'baozi_zhou', name: '包子粥铺', detail: '包子、粥、豆浆油条', signature: ['包子', '豆浆油条'], price: [10, 25], scene: ['breakfast', 'lunch'], duration: 25, contains: ['pork', 'gluten'], disabled: true, remark: '不适合聚餐，留档' },
      { key: 'jianbing', name: '煎饼果子', detail: '现摊煎饼，加蛋加薄脆', signature: ['煎饼果子'], price: [10, 20], scene: ['breakfast', 'quick'], duration: 15, contains: ['gluten', 'egg'], disabled: true, remark: '不适合聚餐，留档' },
      { key: 'zhaji_kuaican', name: '炸鸡快餐', detail: '连锁炸鸡汉堡，出餐快', signature: ['炸鸡', '汉堡'], price: [30, 60], contains: ['poultry', 'gluten'], flavor: ['油炸', '咸鲜'], disabled: true, remark: '不适合聚餐，留档' },
      { key: 'jiaozi', name: '饺子馄饨', detail: '北方主食，可点多种馅料', signature: ['猪肉饺子', '馄饨'], price: [20, 40], duration: 45, group: 3, contains: ['pork', 'gluten'], disabled: true, remark: '不适合聚餐，留档' },
      { key: 'zizhu_can', name: '自助餐', detail: '固定价位随便吃', signature: ['自助餐台'], price: [50, 120], scene: ['lunch', 'dinner'], duration: 80, group: 5, disabled: true, remark: '不适合聚餐，留档' },
      { key: 'shitang', name: '校园食堂', detail: '最省钱的选择，菜品稳定', signature: ['打饭窗口'], price: [10, 25], scene: ['breakfast', 'lunch', 'dinner'], duration: 40, group: 4, wait: 10, disabled: true, remark: '不适合聚餐，留档' },
      { key: 'jiachang_quan', name: '家常菜馆', detail: '平价小炒，人多可点一桌', signature: ['小炒肉', '番茄炒蛋'], price: [40, 70], scene: ['lunch', 'dinner'], duration: 75, group: 3, form: 'stirfry', contains: ['pork'], flavor: ['咸鲜', '酱香'], disabled: true, remark: '不适合聚餐，留档' },
      { key: 'chou_doufu', name: '长沙臭豆腐', detail: '外酥内嫩，街边一份装', signature: ['臭豆腐'], subgroup: '湖南', region: 'xiang', spice: 2, price: [10, 20], scene: ['quick', 'supper'], duration: 20, role: 'snack', disabled: true, remark: '不适合聚餐，留档' },
      { key: 'luwei', name: '卤味小吃', detail: '鸭脖、卤蛋、卤藕片', signature: ['鸭脖', '卤藕片'], price: [20, 40], scene: ['supper', 'quick'], duration: 20, role: 'snack', contains: ['pork', 'poultry'], disabled: true, remark: '不适合聚餐，留档' }
    ]
  },

  /* ================= 19. 轻食·素食 ================= */
  {
    id: 'qingshi',
    name: '轻食·素食',
    family: 'light',
    aliases: ['轻食', '健康餐', '素食', '减脂餐', '沙拉'],
    defaults: {
      spice: 0, spiceAdj: 0, numb: 0, oil: 1,
      price: [30, 60], scene: ['lunch', 'quick'], duration: 30,
      flavor: ['清淡', '鲜'],
      ambience: ['quiet', 'photogenic'],
      group: 1, wait: 5, form: 'snack',
      diet: ['vegetarian_ok'], removable: ['onion']
    },
    leaves: [
      { key: 'shala', name: '沙拉碗', detail: '自选基底、蛋白、酱汁，热量可查', signature: ['鸡胸沙拉', '金枪鱼沙拉'], price: [30, 55], diet: ['vegetarian_ok', 'vegan_ok', 'gluten_free_ok'], contains: ['dairy'] },
      { key: 'poke', name: '波奇饭', detail: '夏威夷式生鱼丁盖饭，配牛油果', signature: ['三文鱼波奇饭'], price: [35, 60], form: 'rice', contains: ['seafood', 'soy', 'sesame'] },
      { key: 'sucai_guan', name: '素菜馆', detail: '全素斋菜，可做素版荤菜造型', signature: ['素红烧肉', '罗汉斋', '素蟹粉'], aliases: ['素菜', '素食馆', '斋菜'], price: [50, 100], scene: ['lunch', 'dinner'], duration: 80, group: 4, diet: ['vegetarian_ok', 'vegan_ok', 'halal_ok'], flavor: ['清淡', '鲜'] },
      { key: 'qingshi_biandang', name: '轻食便当', detail: '低卡配比好，标注热量与蛋白', signature: ['低卡便当'], price: [30, 55], form: 'rice', diet: ['vegetarian_ok', 'gluten_free_ok'], contains: ['dairy'], disabled: true, remark: '不适合聚餐，留档' },
      { key: 'jianshen_can', name: '健身餐', detail: '高蛋白低脂，鸡胸牛排配糙米', signature: ['鸡胸糙米饭'], price: [35, 70], contains: ['dairy', 'poultry'], disabled: true, remark: '不适合聚餐，留档' },
      { key: 'zhou_tang', name: '粥汤清汤面', detail: '白粥、汤面、鸡蛋羹', signature: ['白粥', '鸡蛋羹'], price: [15, 35], scene: ['breakfast', 'supper', 'quick'], duration: 35, form: 'noodle', diet: ['vegetarian_ok'], contains: ['pork', 'gluten'], disabled: true, remark: '不适合聚餐，留档' }
    ]
  },

  /* ================= 20. 甜品·饮品 =================
   * 全部留档：不属于"聚餐"选择，留给后续 下午茶 / 一人食 模块
   * ============================================================= */
  {
    id: 'dessert',
    name: '甜品·饮品',
    family: 'dessert',
    aliases: ['甜品', '饮品', '下午茶', '奶茶', '咖啡'],
    defaults: {
      spice: 0, spiceAdj: 0, numb: 0, oil: 1,
      price: [25, 55], scene: ['teatime', 'supper'], duration: 60,
      flavor: ['甜'],
      ambience: ['photogenic', 'quiet'],
      group: 1, wait: 10, form: 'dessert', role: 'dessert', removable: [],
      disabled: true
    },
    leaves: [
      { key: 'naicha', name: '奶茶', detail: '可调糖度冰度', signature: ['珍珠奶茶', '果茶'], price: [15, 30], scene: ['teatime', 'quick'], duration: 30, contains: ['dairy'], remark: '不属于聚餐，留档', disabled: true },
      { key: 'kafei', name: '咖啡', detail: '手冲、美式、拿铁，可久坐', signature: ['手冲咖啡', '拿铁'], price: [25, 50], scene: ['teatime', 'breakfast'], duration: 70, ambience: ['quiet', 'photogenic'], contains: ['dairy'], remark: '不属于聚餐，留档', disabled: true },
      { key: 'dangao', name: '蛋糕甜品', detail: '切件蛋糕、舒芙蕾、提拉米苏', signature: ['提拉米苏', '舒芙蕾'], price: [35, 70], contains: ['dairy', 'gluten', 'egg'], remark: '不属于聚餐，留档', disabled: true },
      { key: 'tangshui', name: '糖水', detail: '双皮奶、杨枝甘露、龟苓膏', signature: ['双皮奶', '杨枝甘露'], price: [15, 35], contains: ['dairy'], remark: '不属于聚餐，留档', disabled: true },
      { key: 'bingqilin', name: '冰淇淋', detail: 'gelato、雪糕、甜筒', signature: ['gelato', '甜筒'], price: [15, 35], contains: ['dairy'], remark: '不属于聚餐，留档', disabled: true },
      { key: 'xiabucha', name: '下午茶套餐', detail: '三层点心架配茶', signature: ['三层点心架'], price: [60, 150], scene: ['teatime'], duration: 90, group: 3, ambience: ['photogenic', 'quiet'], contains: ['dairy', 'gluten', 'egg'], remark: '不属于聚餐，留档', disabled: true },
    ]
  }
];

/* ==================================================================
 * 四、索引构建
 * ================================================================== */

function mergeAttrs(base, over) {
  const out = {};
  const keys = Object.keys(base);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    out[k] = Array.isArray(base[k]) ? base[k].slice() : base[k];
  }
  if (!over) return out;
  const ok = Object.keys(over);
  for (let j = 0; j < ok.length; j++) {
    const k = ok[j];
    out[k] = Array.isArray(over[k]) ? over[k].slice() : over[k];
  }
  return out;
}

/**
 * 菜系副标题：在问卷/卡片上跟菜系名一起显示。
 * 用户不认识"赣鄂"，但认识"藜蒿炒腊肉、瓦罐汤"——所以菜系不能光给名字。
 */
const CAT_HINTS = {
  chuanyu: '回锅肉 · 水煮鱼',
  xiang: '剁椒鱼头 · 小炒肉',
  gane: '藜蒿炒腊肉 · 瓦罐汤',
  yuegang: '虾饺 · 烧鹅 · 肠粉',
  jiangzhe: '红烧肉 · 西湖醋鱼',
  jinglu: '烤鸭 · 京酱肉丝 · 爆肚',
  dongbei: '锅包肉 · 铁锅炖',
  xibei: '大盘鸡 · 羊肉串',
  yungui: '酸汤鱼 · 汽锅鸡',
  min: '佛跳墙 · 卤肉饭',
  hui: '臭鳜鱼 · 毛豆腐',
  hotpot: '毛肚 · 菌汤锅 · 椰子鸡',
  bbq: '羊肉串 · 烤鱼 · 五花肉',
  japanese: '刺身 · 拉面 · 寿司',
  korean: '炸鸡 · 石锅拌饭',
  seasia: '冬阴功 · 河粉 · 咖喱',
  western: '意面 · 披萨 · 牛排',
  jiancan: '螺蛳粉 · 肉夹馍 · 瓦罐汤',
  qingshi: '沙拉 · 素菜',
  dessert: '奶茶 · 咖啡'
};

const LEAVES = {};
const LEAF_LIST = [];
const CATEGORY_INDEX = {};
const NON_ATTR_KEYS = ['key', 'name', 'detail', 'aliases', 'region', 'subgroup', 'remark'];
const FLAT = ['spice', 'spiceAdj', 'numb', 'numbAdj', 'oil', 'price', 'duration',
  'role', 'scene', 'flavor', 'ambience', 'group', 'wait', 'form',
  'diet', 'contains', 'removable', 'signature', 'disabled'];

for (let ci = 0; ci < CATEGORIES.length; ci++) {
  const cat = CATEGORIES[ci];
  const catDefaults = mergeAttrs(BASE, cat.defaults);

  CATEGORY_INDEX[cat.id] = {
    id: cat.id,
    name: cat.name,
    hint: CAT_HINTS[cat.id] || '',
    family: cat.family,
    familyName: ENUMS.family[cat.family] || cat.family,
    aliases: (cat.aliases || []).slice(),
    leafIds: []
  };

  for (let li = 0; li < cat.leaves.length; li++) {
    const raw = cat.leaves[li];

    const overrides = {};
    const rk = Object.keys(raw);
    for (let k = 0; k < rk.length; k++) {
      if (NON_ATTR_KEYS.indexOf(rk[k]) === -1) overrides[rk[k]] = raw[rk[k]];
    }
    const attrs = mergeAttrs(catDefaults, overrides);

    const leaf = {
      id: cat.id + '.' + raw.key,
      key: raw.key,
      name: raw.name,
      // 去掉括号后的名字：用于紧凑卡片、文本匹配
      baseName: String(raw.name).split('（')[0].split('(')[0],
      hint: '',
      detail: raw.detail || '',
      aliases: (raw.aliases || []).slice(),
      categoryId: cat.id,
      categoryName: cat.name,
      family: cat.family,
      familyName: ENUMS.family[cat.family] || cat.family,
      region: raw.region || cat.id,
      subgroup: raw.subgroup || '',
      remark: raw.remark || '',
      attrs: attrs
    };
    for (let f = 0; f < FLAT.length; f++) leaf[FLAT[f]] = attrs[FLAT[f]];

    // 副标题：招牌菜前几个。卡片上「名称 + 副标题」一起出，用户不用点问号也能懂。
    leaf.hint = (leaf.signature || []).slice(0, 4).join(' · ');

    LEAVES[leaf.id] = leaf;
    LEAF_LIST.push(leaf);
    CATEGORY_INDEX[cat.id].leafIds.push(leaf.id);
  }
}

/* ==================================================================
 * 五、查询 API
 * ================================================================== */

function getLeaf(id) { return LEAVES[id] || null; }
function getCategory(id) { return CATEGORY_INDEX[id] || null; }
function allLeaves() { return LEAF_LIST.slice(); }
function allCategories() {
  return Object.keys(CATEGORY_INDEX).map(function (k) { return CATEGORY_INDEX[k]; });
}

/** 在用（未留档）的品类 —— 决策候选池只从这里取 */
function activeLeaves() {
  return LEAF_LIST.filter(function (l) { return !l.disabled; });
}
/** 留档品类（一人食 / 下午茶模块备用） */
function archivedLeaves() {
  return LEAF_LIST.filter(function (l) { return l.disabled; });
}

function leavesOf(categoryId) {
  const c = CATEGORY_INDEX[categoryId];
  if (!c) return [];
  return c.leafIds.map(function (id) { return LEAVES[id]; });
}
function activeLeavesOf(categoryId) {
  return leavesOf(categoryId).filter(function (l) { return !l.disabled; });
}

function byForm(form) {
  return activeLeaves().filter(function (l) { return l.form === form; });
}
function byRole(role) {
  return activeLeaves().filter(function (l) { return l.role === role; });
}
function isMainDish(leaf) { return !!leaf && leaf.role === 'main' && !leaf.disabled; }

/** 按菜系归属反查（跨类目）：「想吃粤菜」= 粤港菜 + 火锅里的潮汕牛肉/椰子鸡 */
function byRegion(regionId) {
  return activeLeaves().filter(function (l) { return l.region === regionId; });
}

function filterLeaves(fn) { return LEAF_LIST.filter(fn); }

/**
 * 分层泛化
 * @param {string[]} leafIds
 * @param {number} level 2=subgroup 1=category 0=family
 */
function groupBy(leafIds, level) {
  const map = {};
  const order = [];
  for (let i = 0; i < leafIds.length; i++) {
    const leaf = LEAVES[leafIds[i]];
    if (!leaf) continue;
    let gid, gname;
    if (level === 0) { gid = leaf.family; gname = leaf.familyName; }
    else if (level === 2) { gid = leaf.categoryId + '|' + leaf.subgroup; gname = leaf.subgroup || leaf.categoryName; }
    else { gid = leaf.categoryId; gname = leaf.categoryName; }
    if (!map[gid]) { map[gid] = { id: gid, name: gname, leafIds: [] }; order.push(gid); }
    map[gid].leafIds.push(leaf.id);
  }
  return order.map(function (gid) { return map[gid]; });
}

/**
 * 文本匹配。三层优先级：名称/别名 > 类目名 > 招牌菜。
 * 招牌菜参与匹配，是为了让"想吃水煮鱼"能落到川味家常菜馆，
 * 而不是因为"水煮鱼"已经不再是独立品类就匹配不上。
 */
function matchText(text) {
  const t = String(text || '');
  const hits = [];
  if (!t) return hits;

  for (let i = 0; i < LEAF_LIST.length; i++) {
    const leaf = LEAF_LIST[i];
    // baseName 优先：用户会说"京味菜"，不会说"京味菜（京酱肉丝·爆肚）"
    const words = [leaf.baseName, leaf.name].concat(leaf.aliases || []);
    for (let j = 0; j < words.length; j++) {
      const w = words[j];
      if (w && t.indexOf(w) > -1) {
        hits.push({ kind: 'leaf', id: leaf.id, name: leaf.name, word: w, wordLen: w.length, via: 'name' });
        break;
      }
    }
  }

  const catIds = Object.keys(CATEGORY_INDEX);
  for (let c = 0; c < catIds.length; c++) {
    const cat = CATEGORY_INDEX[catIds[c]];
    const words = [cat.name].concat(cat.aliases || []);
    for (let j = 0; j < words.length; j++) {
      const w = words[j];
      if (w && t.indexOf(w) > -1) {
        hits.push({ kind: 'category', id: cat.id, name: cat.name, word: w, wordLen: w.length - 0.5, via: 'category' });
        break;
      }
    }
  }

  for (let i = 0; i < LEAF_LIST.length; i++) {
    const leaf = LEAF_LIST[i];
    const sig = leaf.signature || [];
    for (let j = 0; j < sig.length; j++) {
      const w = sig[j];
      if (w && w.length >= 2 && t.indexOf(w) > -1) {
        hits.push({ kind: 'leaf', id: leaf.id, name: leaf.name, word: w, wordLen: w.length - 1.5, via: 'signature' });
        break;
      }
    }
  }

  hits.sort(function (a, b) { return b.wordLen - a.wordLen; });

  /**
   * 两级清洗，解决"想吃海鲜饭 → 打边炉"这类误命中：
   *   1. 长词遮蔽：如果命中的词是另一个更长命中的子串，丢掉短的
   *      （"海鲜" 被 "海鲜饭" 覆盖，打边炉就不会被选中）
   *   2. 同一条目只留一条：名字和招牌菜同时命中时，只保留分高的那条
   */
  const shadowed = hits.filter(function (h) {
    for (let i = 0; i < hits.length; i++) {
      const o = hits[i];
      if (o === h) continue;
      if (o.word && h.word && o.word.length > h.word.length && o.word.indexOf(h.word) > -1) return false;
    }
    return true;
  });

  const seen = {};
  const out = [];
  for (let i = 0; i < shadowed.length; i++) {
    const k = shadowed[i].kind + '|' + shadowed[i].id;
    if (seen[k]) continue;
    seen[k] = true;
    out.push(shadowed[i]);
  }
  return out;
}

function spiceLabel(n) { return ENUMS.spice[n] || String(n); }
function numbLabel(n) { return ENUMS.numb[n] || String(n); }
function priceLabel(price) {
  if (!price || price.length < 2) return '';
  return '¥' + price[0] + '–' + price[1];
}

/** UI 卡片副标题：优先展示招牌菜（用户认的是菜，不是菜系） */
function describe(leaf) {
  if (!leaf) return '';
  if (leaf.signature && leaf.signature.length) return leaf.signature.slice(0, 4).join(' · ');
  return leaf.detail || '';
}

/** 有效辣度：adj 2 → 0；adj 1 → max(0, spice-2)；adj 0 → 原值 */
function effectiveSpiceFor(leaf) {
  const adj = leaf.spiceAdj || 0;
  if (adj >= 2) return 0;
  if (adj === 1) return Math.max(0, (leaf.spice || 0) - 2);
  return leaf.spice || 0;
}
function canEatSpice(leaf, tolerance) {
  if (!leaf || leaf.disabled) return false;
  return effectiveSpiceFor(leaf) <= tolerance;
}
function effectiveNumbFor(leaf) {
  const adj = typeof leaf.numbAdj === 'number' ? leaf.numbAdj : 0;
  if (adj >= 2) return 0;
  if (adj === 1) return Math.max(0, (leaf.numb || 0) - 2);
  return leaf.numb || 0;
}

/* ==================================================================
 * 六、统计
 * ================================================================== */

const STATS = (function () {
  const byFamily = {}, byForm = {}, byRole = {}, byCategory = {};
  let active = 0, archived = 0;
  for (let i = 0; i < LEAF_LIST.length; i++) {
    const l = LEAF_LIST[i];
    if (l.disabled) archived++; else active++;
    byFamily[l.family] = (byFamily[l.family] || 0) + 1;
    byForm[l.form] = (byForm[l.form] || 0) + 1;
    byRole[l.role] = (byRole[l.role] || 0) + 1;
    byCategory[l.categoryId] = (byCategory[l.categoryId] || 0) + 1;
  }
  return {
    version: TAXONOMY_VERSION,
    categories: CATEGORIES.length,
    leaves: LEAF_LIST.length,
    active: active,
    archived: archived,
    signatureCount: LEAF_LIST.reduce(function (s, l) { return s + (l.signature || []).length; }, 0),
    byFamily: byFamily,
    byForm: byForm,
    byRole: byRole,
    byCategory: byCategory
  };
})();

/* ==================================================================
 * 七、形态视图
 * ================================================================== */

const VIEWS = [
  { id: 'view.hotpot', name: '火锅', form: 'hotpot' },
  { id: 'view.bbq', name: '烧烤烤肉', form: 'bbq' },
  { id: 'view.stirfry', name: '小炒正餐', form: 'stirfry' },
  { id: 'view.noodle', name: '粉面', form: 'noodle' },
  { id: 'view.rice', name: '饭类', form: 'rice' },
  { id: 'view.snack', name: '快餐小吃', form: 'snack' },
  { id: 'view.dessert', name: '甜品饮品', form: 'dessert' }
];

module.exports = {
  TAXONOMY_VERSION: TAXONOMY_VERSION,
  ENUMS: ENUMS,
  BASE: BASE,
  VIEWS: VIEWS,
  STATS: STATS,
  CATEGORIES: CATEGORY_INDEX,
  LEAVES: LEAVES,

  getLeaf: getLeaf,
  getCategory: getCategory,
  allLeaves: allLeaves,
  activeLeaves: activeLeaves,
  archivedLeaves: archivedLeaves,
  allCategories: allCategories,
  leavesOf: leavesOf,
  activeLeavesOf: activeLeavesOf,
  byForm: byForm,
  byRole: byRole,
  byRegion: byRegion,
  isMainDish: isMainDish,
  filterLeaves: filterLeaves,
  groupBy: groupBy,
  matchText: matchText,

  spiceLabel: spiceLabel,
  numbLabel: numbLabel,
  priceLabel: priceLabel,
  describe: describe,

  effectiveSpiceFor: effectiveSpiceFor,
  canEatSpice: canEatSpice,
  effectiveNumbFor: effectiveNumbFor
};
