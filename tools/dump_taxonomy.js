/**
 * dump_taxonomy.js —— 把 core/taxonomy.js 导出为 JSON，供 build_xlsx.py 生成 Excel
 * 用法：node tools/dump_taxonomy.js [输出路径]
 */
const path = require('path');
const fs = require('fs');

const T = require(path.join(__dirname, '..', 'miniprogram', 'core', 'taxonomy.js'));

const out = process.argv[2] || path.join(__dirname, 'taxonomy.json');

const leaves = T.allLeaves().map(function (l) {
  return {
    id: l.id,
    key: l.key,
    name: l.name,
    baseName: l.baseName,
    hint: l.hint,
    categoryId: l.categoryId,
    categoryName: l.categoryName,
    familyName: l.familyName,
    region: l.region,
    regionName: (T.getCategory(l.region) || {}).name || l.region,
    subgroup: l.subgroup || '',
    signature: l.signature || [],
    contains: l.contains || [],
    disabled: !!l.disabled,
    remark: l.remark || '',
    // 内部字段：不进入 Excel 主表，回写时按 id 保留
    spice: l.spice,
    spiceAdj: l.spiceAdj,
    numb: l.numb,
    numbAdj: l.numbAdj,
    oil: l.oil,
    price: l.price,
    duration: l.duration,
    role: l.role,
    scene: l.scene,
    flavor: l.flavor,
    ambience: l.ambience,
    group: l.group,
    wait: l.wait,
    form: l.form,
    diet: l.diet,
    removable: l.removable,
    detail: l.detail
  };
});

const categories = T.allCategories().map(function (c) {
  return {
    id: c.id,
    name: c.name,
    hint: c.hint,
    familyName: c.familyName,
    aliases: c.aliases,
    leafCount: c.leafIds.length,
    activeCount: c.leafIds.filter(function (id) { return !T.getLeaf(id).disabled; }).length
  };
});

const payload = {
  version: T.TAXONOMY_VERSION,
  stats: T.STATS,
  enums: T.ENUMS,
  categories: categories,
  leaves: leaves
};

fs.writeFileSync(out, JSON.stringify(payload, null, 2), 'utf8');
console.log('written:', out);
console.log('categories:', categories.length, '| leaves:', leaves.length,
  '| active:', T.STATS.active, '| archived:', T.STATS.archived,
  '| signatures:', T.STATS.signatureCount);
