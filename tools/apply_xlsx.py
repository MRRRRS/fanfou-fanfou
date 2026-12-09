# -*- coding: utf-8 -*-
"""
apply_xlsx.py —— 把 Excel 里的人工改动回写进 taxonomy.js
用法: python apply_xlsx.py <xlsx> <taxonomy.js>

只处理表格里存在的四类改动：
  1. 细分品类名称  2. 招牌菜（用「、」分隔）  3. 状态（启用/留档）
其余字段（辣度、人均、时段…表格里没有）原样保留。

改名时会把旧简称自动并入 aliases，保证口语仍能匹配到。
"""
import re
import sys
from openpyxl import load_workbook

XLSX = sys.argv[1] if len(sys.argv) > 1 else "品类树.xlsx"
JS = sys.argv[2] if len(sys.argv) > 2 else "miniprogram/core/taxonomy.js"

wb = load_workbook(XLSX)
ws = wb["2-细分品类"]
hdr = [c.value for c in ws[4]]
idx = {h: i for i, h in enumerate(hdr)}

COL_ID = idx["id"]
COL_NAME = idx["细分品类（用户看到的完整名称）"]
COL_SIG = idx["招牌菜全表"]
COL_ST = idx["状态"]

rows = [r for r in ws.iter_rows(min_row=5, values_only=True) if r[COL_ID]]
lines = open(JS, encoding="utf-8").read().split("\n")

NAME_RE = re.compile(r"name: '(?:[^'\\]|\\.)*'")
SIG_RE = re.compile(r"signature: \[[^\]]*\]")
ALIAS_RE = re.compile(r"aliases: \[[^\]]*\]")

def esc(s):
    return s.replace("\\", "\\\\").replace("'", "\\'")

def base_of(name):
    return re.split(r"[（(]", name)[0].strip()

def split_sig(s):
    if not s:
        return []
    return [x.strip() for x in re.split(r"[、,，]", s) if x.strip()]

report = {"renamed": [], "sig": [], "status": [], "missing": []}

for r in rows:
    lid = r[COL_ID]
    key = lid.split(".", 1)[1]
    new_name = (r[COL_NAME] or "").strip()
    new_sig = split_sig(r[COL_SIG])
    new_status = (r[COL_ST] or "").strip()

    hit = None
    for i, line in enumerate(lines):
        if ("key: '%s'" % key) in line:
            hit = i
            break
    if hit is None:
        report["missing"].append(lid)
        continue

    line = lines[hit]
    old_name_m = NAME_RE.search(line)
    if old_name_m and new_name:
        old_name = old_name_m.group(0)[7:-1]
        if old_name != new_name:
            report["renamed"].append("%s -> %s" % (old_name, new_name))
            line = line.replace(old_name_m.group(0), "name: '%s'" % esc(new_name))
            # 旧简称并入 aliases，保证"西北羊肉"这类口语仍可命中
            old_base = base_of(old_name)
            new_base = base_of(new_name)
            if old_base != new_base:
                am = ALIAS_RE.search(line)
                if am:
                    inner = am.group(0)[len("aliases: ["):-1]
                    existing = [x.strip().strip("'") for x in inner.split(",") if x.strip()]
                    if old_base not in existing:
                        merged = (inner + ", " if inner.strip() else "") + "'%s'" % esc(old_base)
                        line = line.replace(am.group(0), "aliases: [%s]" % merged)
                else:
                    line = line.replace("name: '%s'" % esc(new_name),
                                        "name: '%s', aliases: ['%s']" % (esc(new_name), esc(old_base)))

    if new_sig:
        sm = SIG_RE.search(line)
        new_sig_str = "signature: [%s]" % ", ".join("'%s'" % esc(x) for x in new_sig)
        if sm:
            old_sig = [x.strip().strip("'") for x in sm.group(0)[len("signature: ["):-1].split(",") if x.strip()]
            if old_sig != new_sig:
                report["sig"].append("%s: %s -> %s" % (base_of(new_name), "、".join(old_sig), "、".join(new_sig)))
            line = line.replace(sm.group(0), new_sig_str)
        else:
            line = line.replace("name: '%s'" % esc(new_name), "name: '%s', %s" % (esc(new_name), new_sig_str))

    want_disabled = (new_status == "留档")
    has_disabled = "disabled: true" in line
    if want_disabled and not has_disabled:
        # 在行尾的对象闭合前插入
        line = re.sub(r"\s*\}\s*,?\s*$", ", disabled: true }," , line)
        report["status"].append("%s: 启用 -> 留档" % base_of(new_name))
    elif (not want_disabled) and has_disabled:
        line = line.replace(", disabled: true", "").replace("disabled: true, ", "").replace("disabled: true", "")
        report["status"].append("%s: 留档 -> 启用" % base_of(new_name))

    lines[hit] = line

open(JS, "w", encoding="utf-8").write("\n".join(lines))

print("改名 %d 项:" % len(report["renamed"]))
for x in report["renamed"]:
    print("  ", x)
print("招牌菜调整 %d 项:" % len(report["sig"]))
for x in report["sig"]:
    print("  ", x)
print("状态调整 %d 项:" % len(report["status"]))
for x in report["status"]:
    print("  ", x)
if report["missing"]:
    print("表中找不到的 id:", report["missing"])
