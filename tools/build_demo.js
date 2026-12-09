/**
 * build_demo.js —— 把 CommonJS 模块内联进一个单文件 HTML
 * 用法：node tools/build_demo.js
 * 产出：demo/index.html（双击即可打开，也可直接上传/转发）
 *
 * 为什么要内联：单个 HTML 没有跨域、没有模块加载问题，
 * 发文件给同学、拷到 U 盘、传到任意静态托管都能直接跑。
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const CORE = path.join(ROOT, 'miniprogram', 'core');

function read(p) { return fs.readFileSync(p, 'utf8'); }

function wrap(name, src, deps) {
  // 给每个模块造一个独立的 module/require 环境，模拟 CommonJS
  const reqBody = deps && deps.length
    ? 'var require=function(p){' +
      deps.map(function (d) {
        return "if(p.indexOf('" + d.key + "')>-1) return window." + d.global + ";";
      }).join('') +
      'return {};};'
    : 'var require=function(){return {};};';

  return '<script>\n/* ---- ' + name + ' ---- */\n(function(){\n' +
    'var module={exports:{}};' + reqBody + '\n' +
    src + '\n' +
    'window.' + name + '=module.exports;\n})();\n</script>';
}

const taxonomy = read(path.join(CORE, 'taxonomy.js'));
const engine = read(path.join(CORE, 'engine.js'));
const parse = read(path.join(CORE, 'parse.js'));
const app = read(path.join(ROOT, 'demo', 'app.js'));

const scripts = [
  wrap('TAX', taxonomy, []),
  wrap('ENGINE', engine, [{ key: 'taxonomy', global: 'TAX' }]),
  wrap('PARSE', parse, [{ key: 'taxonomy', global: 'TAX' }]),
  '<script>\n/* ---- app ---- */\n' + app + '\n</script>'
].join('\n');

const shell = read(path.join(ROOT, 'demo', 'shell.html'));
const out = shell.replace('<!--SCRIPTS-->', scripts);

const target = path.join(ROOT, 'demo', 'index.html');
fs.writeFileSync(target, out, 'utf8');

const kb = (Buffer.byteLength(out, 'utf8') / 1024).toFixed(1);
console.log('written:', target, '(' + kb + ' KB)');
console.log('打开方式：双击 demo/index.html，或用手机浏览器/微信打开同一个文件');
