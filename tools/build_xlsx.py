# -*- coding: utf-8 -*-
"""
build_xlsx.py —— 把 taxonomy.json 生成为可阅读、可修改的 Excel（v0.3）
用法: python build_xlsx.py <taxonomy.json> <output.xlsx>

v0.3 调整（依用户批注）：
  1. 去掉评分类字段（辣度/麻度/人均/时长/等位/人数/时段/氛围/可去除/饮食/别名/角色）
     —— 这些留在 taxonomy.js 里，回写时按 id 保留原值
  2. 加回「招牌菜」：用户认的是菜，不是菜系名
  3. 「保留 是/否」改为「状态 启用/留档」：否掉的不删，留给一人食模块
  4. 菜系总览自动汇总"代表店型 + 招牌菜"，让一级类一眼看出能吃啥
"""
import json
import sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

JSON_PATH = sys.argv[1] if len(sys.argv) > 1 else "taxonomy.json"
OUT_PATH = sys.argv[2] if len(sys.argv) > 2 else "taxonomy.xlsx"

with open(JSON_PATH, "r", encoding="utf-8") as f:
    data = json.load(f)

ENUMS = data["enums"]
LEAVES = data["leaves"]
CATS = data["categories"]
STATS = data["stats"]
VERSION = data["version"]

INK = "4A423B"
INK_SOFT = "8A7F74"
BAND = ["FFF6EC", "F1F6FC", "F2FAF1", "FBF3F8", "FFFBEC", "F2F4F8"]
GRAY = "A8A8A8"
LINE = Side(style="thin", color="E3DCD3")
BORDER = Border(left=LINE, right=LINE, top=LINE, bottom=LINE)

def labels(map_obj, keys):
    return "、".join(map_obj.get(k, k) for k in (keys or []))

def header(ws, row, cols, fill=INK):
    for i, (name, width) in enumerate(cols, 1):
        c = ws.cell(row=row, column=i, value=name)
        c.font = Font(bold=True, color="FFFFFF", size=10)
        c.fill = PatternFill("solid", fgColor=fill)
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        c.border = BORDER
        ws.column_dimensions[get_column_letter(i)].width = width
    ws.row_dimensions[row].height = 30

CAT_ORDER = {c["id"]: i for i, c in enumerate(CATS)}
wb = Workbook()

# =====================================================================
# Sheet 1 菜系总览
# =====================================================================
ws1 = wb.active
ws1.title = "1-菜系总览"

ws1["A1"] = "搭子，饭否 · 菜系总览"
ws1["A1"].font = Font(size=15, bold=True, color=INK)
ws1["A2"] = (f"版本 {VERSION} · {len(CATS)} 个菜系 · 细分店型 {STATS['active']} 个在用、"
             f"{STATS['archived']} 个留档 · 招牌菜 {STATS['signatureCount']} 道")
ws1["A2"].font = Font(size=10, color=INK_SOFT)

head1 = [("序号", 6), ("菜系", 14), ("副标题（跟着菜系一起显示）", 26), ("所属大类", 12),
         ("在用店型", 9), ("留档", 7), ("代表店型与招牌菜", 62), ("备注", 30)]
header(ws1, 4, head1)

for idx, cat in enumerate(CATS):
    r = 5 + idx
    fill = PatternFill("solid", fgColor=BAND[idx % len(BAND)])
    act = [lf for lf in LEAVES if lf["categoryId"] == cat["id"] and not lf["disabled"]]
    sample = act[:3]
    if not act:
        summary = "（全部留档，暂不参与聚餐推荐）"
    else:
        summary = "；".join(
            lf["name"] + "（" + "、".join(lf["signature"][:3]) + "）" for lf in sample
        )
        if len(act) > 3:
            summary += f" 等 {len(act)} 种"
    vals = [idx + 1, cat["name"], cat["hint"], cat["familyName"], cat["activeCount"],
            cat["leafCount"] - cat["activeCount"], summary, ""]
    for i, v in enumerate(vals, 1):
        c = ws1.cell(row=r, column=i, value=v)
        c.fill = fill
        c.border = BORDER
        c.alignment = Alignment(vertical="center", wrap_text=(i in (3, 7, 8)),
                                horizontal="center" if i in (1, 4, 5, 6) else "left")

r_sum = 5 + len(CATS)
ws1.cell(row=r_sum, column=1, value="合计").font = Font(bold=True)
ws1.cell(row=r_sum, column=2, value=f"{len(CATS)} 个菜系").font = Font(bold=True)
ws1.cell(row=r_sum, column=5, value=STATS["active"]).font = Font(bold=True)
ws1.cell(row=r_sum, column=6, value=STATS["archived"]).font = Font(bold=True)

ws1.freeze_panes = "A5"

# =====================================================================
# Sheet 2 细分店型
# =====================================================================
ws2 = wb.create_sheet("2-细分品类")

H2 = [
    ("序号", 5), ("菜系", 12), ("子类", 8), ("细分品类（用户看到的完整名称）", 26),
    ("菜系归属", 10), ("招牌菜全表", 40), ("含成分", 18), ("状态", 8),
    ("修改意见 / 依据", 34), ("id", 24),
]

ws2["A1"] = "细分品类 —— 决策的基本单位"
ws2["A1"].font = Font(size=14, bold=True, color=INK)
ws2["A2"] = ("「细分品类」= 一类店（肠粉店、江西小炒馆、潮汕牛肉火锅店）。"
             "名称必须自解释：看不懂的写成「X菜（代表菜·代表菜）」，用户不会去点问号。")
ws2["A2"].font = Font(size=10, color=INK_SOFT)

header(ws2, 4, H2)

for idx, lf in enumerate(LEAVES):
    r = 5 + idx
    fill = PatternFill("solid", fgColor=BAND[CAT_ORDER.get(lf["categoryId"], 0) % len(BAND)])
    vals = [
        idx + 1,
        lf["categoryName"],
        lf["subgroup"] or "",
        lf["name"],
        lf["regionName"],
        "、".join(lf["signature"]),
        labels(ENUMS["contains"], lf["contains"]),
        "留档" if lf["disabled"] else "启用",
        lf["remark"],
        lf["id"],
    ]
    for i, v in enumerate(vals, 1):
        c = ws2.cell(row=r, column=i, value=v)
        c.fill = fill
        c.border = BORDER
        c.alignment = Alignment(vertical="center", wrap_text=(i in (6, 7, 9)),
                                horizontal="left" if i in (2, 4, 6, 7, 9) else "center")
    if lf["disabled"]:
        for i in range(1, 8):
            ws2.cell(row=r, column=i).font = Font(color="B0B0B0")
    ws2.cell(row=r, column=10).font = Font(color=GRAY, size=9)

last = 4 + len(LEAVES)
ws2.freeze_panes = "E5"
ws2.auto_filter.ref = f"A4:J{last}"

dv_status = DataValidation(type="list", formula1='"启用,留档"', allow_blank=False)
dv_status.showErrorMessage = False
ws2.add_data_validation(dv_status)
dv_status.add(f"H5:H{last}")

# =====================================================================
# Sheet 3 词表
# =====================================================================
ws3 = wb.create_sheet("3-词表")
ws3["A1"] = "含成分可填的值（用于忌口硬匹配）"
ws3["A1"].font = Font(size=13, bold=True, color=INK)
ws3["A3"] = "中文"; ws3["B3"] = "程序键"
for c in ("A3", "B3"):
    ws3[c].font = Font(bold=True, color="FFFFFF")
    ws3[c].fill = PatternFill("solid", fgColor=INK)
    ws3[c].border = BORDER

r = 4
for k, v in ENUMS["contains"].items():
    ws3.cell(row=r, column=1, value=v).border = BORDER
    ws3.cell(row=r, column=2, value=k).font = Font(size=9, color=GRAY)
    r += 1

r += 1
ws3.cell(row=r, column=1, value="状态说明").font = Font(bold=True, color=INK, size=11)
r += 1
for line in [
    "启用：会进入\"今晚吃什么\"的候选池。",
    "留档：不进候选池，数据保留，供后续「一人食 / 下午茶」模块复用。",
]:
    ws3.cell(row=r, column=1, value=line).font = Font(size=10)
    r += 1

ws3.column_dimensions["A"].width = 46
ws3.column_dimensions["B"].width = 16

# =====================================================================
# Sheet 4 说明
# =====================================================================
ws4 = wb.create_sheet("4-说明")
ws4["A1"] = "这一版改了什么"
ws4["A1"].font = Font(size=15, bold=True, color=INK)

blocks = [
    ("命名规则：名字必须自解释（这一版的重点）", [
        "用户不会去点问号，所以凡是一眼看不出吃什么的，直接写成「X菜（代表菜·代表菜）」。",
        "例：京味菜（京酱肉丝·爆肚）、鲁菜（葱烧海参·九转大肠）、闽菜（佛跳墙·荔枝肉）、烧鸟（鸡肉串烧）、沔阳三蒸（粉蒸肉·蒸鱼）。",
        "一眼就懂的（川渝火锅、刺身、肠粉、螺蛳粉）不加括号，保持清爽。",
        "菜系本身也带副标题：赣鄂 → 藜蒿炒腊肉 · 瓦罐汤，避免用户只看到\"赣鄂\"两个字。",
    ]),
    ("一道菜还是一类店", [
        "水煮鱼、麻婆豆腐、口水鸡都不是独立业态，是店里的招牌 → 并入「川味家常菜馆」的招牌菜；湘西腊味并入「湘式小炒」。",
        "但名称带括号之后，它们依然是用户能认出的标签，不会被藏进问号里。",
        "47 个单独成项的菜被判定为\"一类店\"（肠粉、干蒸、姜母鸭、铜锅饭、烙锅…），因为这些在市面上真有专门做它的店。",
    ]),
    ("已按批注执行的修改", [
        "① 江湖菜 → 川菜小酒馆（参考纯阳小酒馆那种业态）。",
        "② 四星望月 → 江西粉蒸（名字太雅，改成朴素说法）。",
        "③ 顺德菜 → 顺德桑拿鸡（品类名带出招牌）。",
        "④ 京味菜 → 京味小馆，招牌补齐京酱肉丝、爆肚、炸酱面、炒肝。",
        "⑤ 炸鸡啤酒 → 韩式炸鸡（删掉啤酒）。",
        "⑥ 本帮菜招牌补上麻酱拌面。",
        "⑦ 卤肉饭从简餐移到台湾；新增「猪脚饭」单独一类（隆江猪脚饭）。",
        "⑧ 粤港新增「肠粉」「干蒸」两个店型。",
        "⑨ 云贵桂展开：铜锅饭（铜锅油焖鸡）、汽锅鸡、烙锅、酸汤鱼。",
        "⑩ 闽台琼展开：姜母鸭、卤肉饭、台湾菜、海南菜。",
        "⑪ 你否掉的 35 项全部转为「留档」，一条都没删。",
    ]),
    ("怎么改", [
        "① 改店型名或招牌菜：直接改单元格，招牌菜用「、」隔开。",
        "② 不要的：状态改成「留档」（会自动变灰）。想要回来改回「启用」即可。",
        "③ 新增：末尾插一行，填菜系、店型、招牌菜，id 留空。",
        "④ 有判断但不确定怎么改：写在「修改意见 / 依据」里。",
        "改完告诉我，我按 id 回写 taxonomy.js。表里没有的字段（辣度、人均等）会保留原值。",
    ]),
    ("还需要你确认的", [
        "1. 招牌菜我每店写了 3–5 道，有没有写错、或者漏了最该出现的那道？",
        "2. 云贵桂、闽台琼拆出来的店型（铜锅饭、汽锅鸡、烙锅、姜母鸭…）是不是你所在城市真能见到的？",
        "3. 留档的 35 项里，有没有哪一项其实适合聚餐、应该改回启用？",
    ]),
]

r = 3
for title, lines in blocks:
    ws4.cell(row=r, column=1, value=title).font = Font(bold=True, size=12, color=INK)
    r += 1
    for line in lines:
        c = ws4.cell(row=r, column=1, value=line)
        c.font = Font(size=10)
        c.alignment = Alignment(wrap_text=True, vertical="top")
        r += 1
    r += 1

ws4.column_dimensions["A"].width = 118

# ---------- 打印 ----------
ws2.print_title_rows = "4:4"
ws2.page_setup.orientation = "landscape"
ws2.sheet_properties.pageSetUpPr.fitToPage = True
ws2.page_setup.fitToWidth = 1

wb.save(OUT_PATH)
print("written:", OUT_PATH)
print("sheets:", wb.sheetnames)
print("active:", STATS["active"], "| archived:", STATS["archived"], "| signatures:", STATS["signatureCount"])
