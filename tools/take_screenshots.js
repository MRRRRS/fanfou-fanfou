/**
 * take_screenshots.js —— 用无头 Chrome 打开本地 demo，自动截 3 张图
 * 用法：
 *   1) node tools/serve.js            （另开窗口，8080 端口）
 *   2) node tools/take_screenshots.js
 * 需要 puppeteer-core（临时装在别处也可，用 PUPPETEER_PATH 指定）
 */
const path = require('path');
const fs = require('fs');

const puppeteer = require(process.env.PUPPETEER_PATH || 'puppeteer-core');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, '截图');
const BASE = process.env.DEMO_URL || 'http://localhost:8080/';

const CHROME = process.env.CHROME_PATH ||
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

(async () => {
  fs.mkdirSync(OUT, { recursive: true });

  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--hide-scrollbars']
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });

  let lastDialog = '';
  page.on('dialog', async function (d) {
    lastDialog = d.message();
    await d.dismiss().catch(function () {});
  });

  async function clickText(txt) {
    const ok = await page.evaluate(function (t) {
      const els = Array.from(document.querySelectorAll('button'));
      const el = els.find(function (b) { return b.textContent.indexOf(t) > -1; });
      if (!el) return false;
      el.click();
      return true;
    }, txt);
    if (!ok) throw new Error('找不到按钮：' + txt);
    await sleep(350);
  }

  /* 1. 首页（我的局） */
  await page.goto(BASE, { waitUntil: 'networkidle2' });
  await sleep(400);
  await page.screenshot({ path: path.join(OUT, '1-首页.png'), fullPage: false });
  console.log('✓ 1-首页.png');

  /* 2. 结果页：一键载入 6 人局 → 先看看结果 */
  await clickText('一键载入演示');
  await clickText('出结果');
  await sleep(300);
  // 整页截图时把固定底栏隐藏，否则它会压在内容中间
  await page.evaluate(function () { var t = document.querySelector('.tabbar'); if (t) t.style.display = 'none'; });
  await page.screenshot({ path: path.join(OUT, '2-结果页.png'), clip: { x: 0, y: 0, width: 390, height: 950 } });
  console.log('✓ 2-结果页.png');

  /* 3. 分享卡片页：点分享拿到链接，再打开它 */
  // 无头环境里 navigator.share 不工作，屏蔽掉，让它走「复制链接 + 弹窗」分支
  await page.evaluate(function () {
    try { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); } catch (e) {}
  });
  lastDialog = '';
  await clickText('分享结果卡片');
  await sleep(800);

  const link = (lastDialog.match(/https?:\/\/\S+/) || [])[0];
  if (!link) throw new Error('没拿到分享链接，dialog=' + lastDialog.slice(0, 80));

  // 同一页面只改 hash 不会重新渲染，必须用新页面打开
  const shared = await browser.newPage();
  await shared.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await shared.goto(link, { waitUntil: 'networkidle2' });
  await sleep(500);
  await shared.evaluate(function () { var t = document.querySelector('.tabbar'); if (t) t.style.display = 'none'; });
  await shared.screenshot({ path: path.join(OUT, '3-分享卡片.png'), clip: { x: 0, y: 0, width: 390, height: 950 } });
  await shared.close();
  console.log('✓ 3-分享卡片.png');

  await browser.close();
  console.log('截图完成，目录：' + OUT);
})().catch(function (e) {
  console.error('失败：', e.message);
  process.exit(1);
});
