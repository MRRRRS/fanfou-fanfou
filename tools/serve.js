/**
 * serve.js —— 本地起一个静态服务，让定位和分享链接能真正工作
 * 用法：node tools/serve.js  →  浏览器打开 http://localhost:8080
 *
 * 为什么需要它：
 *   浏览器只在"安全上下文"下提供定位（https 或 http://localhost）。
 *   直接双击 index.html（file://）时，Chrome/Safari 一定拒绝定位，
 *   而且生成不了别人能打开的分享链接。用 localhost 打开两者都正常。
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', 'demo');
const PORT = Number(process.env.PORT) || 8080;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

http.createServer(function (req, res) {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/') p = '/index.html';

  const file = path.join(ROOT, p);
  if (file.indexOf(ROOT) !== 0) { res.writeHead(403); res.end('forbidden'); return; }

  fs.readFile(file, function (err, buf) {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 ' + p);
      return;
    }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    res.end(buf);
  });
}).listen(PORT, function () {
  console.log('饭否饭否 —— 本地预览');
  console.log('  打开： http://localhost:' + PORT);
  console.log('  定位、分享链接在这个地址下都能正常工作');
});
