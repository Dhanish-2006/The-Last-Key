import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 800, height: 500 } }); page.setDefaultTimeout(180000);
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('http://127.0.0.1:3001/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.__ready, null, { timeout: 120000 });
const route = JSON.parse(process.argv[2] || '[]'); const startAt = JSON.parse(process.argv[3] || 'null');
const out = await page.evaluate(([route, startAt]) => {
  const g = window.__game; const res = [];
  g.start('easy'); g.freezeAI(true); g.lowQuality && g.lowQuality();
  if (startAt) { g.player.pos.set(startAt[0], startAt[2], startAt[1]); g.player.footY = startAt[2]; g.player.viewY = startAt[2]; g.player.fallVel = 0; g.player.falling = false; }
  const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code }));
  key('keydown', 'KeyW');
  for (const [tx, tz] of route) {
    let minD = 1e9; const start = [g.player.pos.x.toFixed(2), g.player.pos.z.toFixed(2), (g.player.footY + 7.3).toFixed(2)];
    for (let i = 0; i < 60; i++) {
      const px = g.player.pos.x, pz = g.player.pos.z, d = Math.hypot(tx - px, tz - pz); minD = Math.min(minD, d);
      if (d < 0.45) break;
      g.player.yaw = Math.atan2(-(tx - px), -(tz - pz));
      g.simulate(0.2);
    }
    res.push(`-> (${tx},${tz}) from [${start}] ended [${g.player.pos.x.toFixed(2)},${g.player.pos.z.toFixed(2)},${(g.player.footY + 7.3).toFixed(2)}] minD=${minD.toFixed(2)}`);
  }
  key('keyup', 'KeyW');
  return res;
}, [route, startAt]);
console.log(out.join('\n'));
await browser.close();
