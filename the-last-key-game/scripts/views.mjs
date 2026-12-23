import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }); page.setDefaultTimeout(180000);
const logs = []; page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message.slice(0, 300)));
await page.goto('http://127.0.0.1:3001/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.__ready, null, { timeout: 120000 });
await page.evaluate(() => { const g = window.__game; g.lowQuality(); g.start('normal'); g.freezeAI(true); document.getElementById('intro-caption').classList.add('hidden'); });
const shots = JSON.parse(process.argv[2] || '[]');
for (const [name, x, z, yaw, pitch, fy] of shots) {
  await page.evaluate(([x, z, yaw, pitch, fy]) => { const g = window.__game; g.setPlayer(x, z, yaw, pitch); if (fy !== undefined && fy !== null) { g.player.footY = fy; g.player.viewY = fy; } g.simulate(0.05); }, [x, z, yaw, pitch, fy]);
  await page.waitForTimeout(3600);
  await page.screenshot({ path: `/tmp/v_${name}.png`, timeout: 120000 });
  console.log('shot', name);
}
console.log(logs.join('\n'));
await browser.close();
