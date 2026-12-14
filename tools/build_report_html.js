/**
 * build_report_html.js —— 把 项目报告.md 转成带样式的 HTML，供浏览器打印成 PDF
 * 用法：node tools/build_report_html.js [输出 html 路径]
 * 只支持报告里用到的语法：标题、表格、代码块、引用、列表、粗体、行内代码。
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const md = fs.readFileSync(path.join(ROOT, '项目报告.md'), 'utf8');
const out = process.argv[2] || path.join(ROOT, '项目报告.html');

function esc(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function inline(s) {
  // 先保护行内代码
  const codes = [];
  s = s.replace(/`([^`]+)`/g, function (_, c) {
    codes.push(c);
    return '\u0000' + (codes.length - 1) + '\u0000';
  });
  // 图片转 base64 内联（HTML 会被移到临时目录，相对路径会失效）
  const imgs = [];
  s = s.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, function (_, alt, src) {
    try {
      const f = path.join(ROOT, src);
      const buf = fs.readFileSync(f);
      const mime = /\.png$/i.test(f) ? 'image/png' : 'image/jpeg';
      imgs.push('<img alt="' + esc(alt) + '" src="data:' + mime + ';base64,' + buf.toString('base64') + '">');
    } catch (e) {
      imgs.push('<span>[' + esc(alt) + ']</span>');
    }
    return '\u0001' + (imgs.length - 1) + '\u0001';
  });
  s = esc(s);
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
  s = s.replace(/\u0000(\d+)\u0000/g, function (_, i) {
    return '<code>' + esc(codes[Number(i)]) + '</code>';
  });
  s = s.replace(/\u0001(\d+)\u0001/g, function (_, i) { return imgs[Number(i)]; });
  return s;
}

const lines = md.split(/\r?\n/);
const html = [];
let inCode = false;
let codeBuf = [];
let tableBuf = [];
let listType = null; // 'ul' | 'ol'

function flushList() {
  if (listType) { html.push('</' + listType + '>'); listType = null; }
}
function flushTable() {
  if (!tableBuf.length) return;
  const rows = tableBuf.filter(function (r) { return !/^\s*\|[\s:|-]+\|\s*$/.test(r); });
  if (rows.length) {
    html.push('<table>');
    rows.forEach(function (r, i) {
      const cells = r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|');
      html.push('<tr>' + cells.map(function (c) {
        const tag = i === 0 ? 'th' : 'td';
        return '<' + tag + '>' + inline(c.trim()) + '</' + tag + '>';
      }).join('') + '</tr>');
    });
    html.push('</table>');
  }
  tableBuf = [];
}

for (let i = 0; i < lines.length; i++) {
  const line = lines[i];

  if (inCode) {
    if (/^```/.test(line)) {
      inCode = false;
      html.push('<pre><code>' + esc(codeBuf.join('\n')) + '</code></pre>');
      codeBuf = [];
    } else {
      codeBuf.push(line);
    }
    continue;
  }

  if (/^```/.test(line)) {
    flushList(); flushTable();
    inCode = true;
    continue;
  }

  if (/^\s*\|.*\|\s*$/.test(line)) {
    flushList();
    tableBuf.push(line);
    continue;
  } else {
    flushTable();
  }

  if (/^#{1,3}\s+/.test(line)) {
    flushList();
    const m = line.match(/^(#{1,3})\s+(.*)$/);
    const level = m[1].length;
    html.push('<h' + level + '>' + inline(m[2]) + '</h' + level + '>');
    continue;
  }

  if (/^\s*---+\s*$/.test(line)) { flushList(); html.push('<hr>'); continue; }

  if (/^\s*>\s?/.test(line)) {
    flushList();
    html.push('<blockquote>' + inline(line.replace(/^\s*>\s?/, '')) + '</blockquote>');
    continue;
  }

  const um = line.match(/^\s*-\s+(.*)$/);
  if (um) {
    if (listType !== 'ul') { flushList(); html.push('<ul>'); listType = 'ul'; }
    html.push('<li>' + inline(um[1]) + '</li>');
    continue;
  }

  const om = line.match(/^\s*\d+\.\s+(.*)$/);
  if (om) {
    if (listType !== 'ol') { flushList(); html.push('<ol>'); listType = 'ol'; }
    html.push('<li>' + inline(om[1]) + '</li>');
    continue;
  }

  flushList();
  if (line.trim() === '') continue;
  html.push('<p>' + inline(line) + '</p>');
}

if (inCode && codeBuf.length) html.push('<pre><code>' + esc(codeBuf.join('\n')) + '</code></pre>');
flushList(); flushTable();

const CSS = `
@page { size: A4; margin: 18mm 16mm; }
body { font: 10.5pt/1.75 "Microsoft YaHei", "PingFang SC", sans-serif; color: #222; }
h1 { font-size: 22pt; margin: 0 0 6pt; }
h2 { font-size: 15pt; border-bottom: 1.5px solid #333; padding-bottom: 3pt; margin: 18pt 0 8pt; page-break-after: avoid; }
h3 { font-size: 12pt; margin: 12pt 0 5pt; page-break-after: avoid; }
p { margin: 5pt 0; }
hr { border: none; border-top: 1px solid #ccc; margin: 12pt 0; }
table { border-collapse: collapse; width: 100%; margin: 6pt 0 10pt; font-size: 9.5pt; page-break-inside: avoid; }
th, td { border: 1px solid #bbb; padding: 4pt 6pt; vertical-align: top; text-align: left; }
th { background: #f2f2f2; font-weight: 600; }
pre { background: #f6f6f6; border: 1px solid #ddd; border-radius: 4px; padding: 7pt 9pt; font-size: 8.5pt; line-height: 1.55; overflow-x: auto; page-break-inside: avoid; white-space: pre-wrap; }
code { font-family: Consolas, "Courier New", monospace; background: #f2f2f2; padding: 0 2pt; border-radius: 2px; font-size: 9pt; }
pre code { background: none; padding: 0; }
blockquote { border-left: 3px solid #bbb; margin: 5pt 0; padding: 2pt 10pt; color: #444; background: #fafafa; }
li { margin: 2pt 0; }
a { color: #0b57d0; text-decoration: none; word-break: break-all; }
img { display: block; max-width: 46%; max-height: 190mm; width: auto; margin: 8pt auto 4pt; border: 1px solid #ddd; border-radius: 4px; page-break-inside: avoid; }
`;

const doc = '<!DOCTYPE html>\n<html lang="zh-CN">\n<head>\n<meta charset="utf-8">\n<title>饭否饭否 - 项目报告</title>\n<style>' + CSS + '</style>\n</head>\n<body>\n' + html.join('\n') + '\n</body>\n</html>\n';

fs.writeFileSync(out, doc, 'utf8');
console.log('written:', out);
