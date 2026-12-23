import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 400 } }); page.setDefaultTimeout(240000);
const errs = []; page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
await page.goto('http://127.0.0.1:3001/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.__ready, null, { timeout: 120000 });
const out = await page.evaluate(() => {
  const g = window.__game; const F = -7.3, U = F + 6.16; const res = []; let fail = 0;
  g.quit(); g.start('easy', 0); g.lowQuality(); g.freezeAI(true); g.player.hidden = true;
  const key = (t, c) => window.dispatchEvent(new KeyboardEvent(t, { code: c }));
  key('keydown', 'KeyW');
  function goTo(name, tx, tz, ty) {
    const from = { x: g.player.pos.x, y: g.player.footY, z: g.player.pos.z };
    const path = g.world.nav.findPath(from, { x: tx, y: ty, z: tz });
    const pts = path.concat([{ x: tx, y: ty, z: tz }]);
    let bad = null, sim = 0;
    for (const p of pts) {
      let reached = false;
      for (let i = 0; i < 140; i++) {
        const px = g.player.pos.x, pz = g.player.pos.z, py = g.player.footY;
        if (Math.hypot(p.x - px, p.y - py, p.z - pz) < 0.4) { reached = true; break; }
        g.player.yaw = Math.atan2(-(p.x - px), -(p.z - pz));
        g.simulate(0.1); sim += 0.1;
      }
      if (!reached) { bad = { want: [p.x, +(p.y - F).toFixed(2), p.z], at: [+g.player.pos.x.toFixed(2), +(g.player.footY - F).toFixed(2), +g.player.pos.z.toFixed(2)] }; break; }
    }
    const ok = !bad;
    res.push((ok ? 'PASS ' : 'FAIL ') + `${name} (${tx},${ty === U ? 'upper' : 'ground'},${tz}) ${ok ? 'in ' + sim.toFixed(1) + 's' : JSON.stringify(bad)} navPts=${path.length}`);
    if (!ok) fail++;
  }
  goTo('hall key', 5.5, -3.45, F);
  goTo('north room', 5.5, -9.5, F);
  goTo('red room key', 16.9, -7.6, F);
  goTo('TV room centre', 15.6, -9.4, F);
  goTo('side room key', -5.3, 6.8, F);
  goTo('kitchen (middle)', -11.5, 3.0, F);
  goTo('kitchen (north part)', -9.5, -8.0, F);
  goTo('back room (middle)', -9.0, 18.0, F);
  goTo('back room (far corner)', -5.0, 22.5, F);
  goTo('upper landing key', 8.15, -13.65, U);
  goTo('upper back room key', 6.65, -13.65, U);
  goTo('upper hall key', 9.05, -7.95, U);
  goTo('upper front room key', 2.9, -2.4, U);
  goTo('upper left wing (over kitchen)', -10.0, -8.0, U);
  goTo('upper left room', -11.0, 2.0, U);
  goTo('upper back-left room', -10.5, 13.5, U);
  goTo('upper back-left room (east)', -5.5, 19.5, U);
  goTo('upper back-left far', -5.0, 22.5, U);
  goTo('upper east room', 17.0, -8.0, U);
  key('keyup', 'KeyW');
  res.push('FAILS=' + fail);
  return res;
});
console.log(out.join('\n')); console.log(errs.join('\n'));
await browser.close();
