// Level test: walks through all levels with the real game controller (teleport only to save walking time).
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } }); page.setDefaultTimeout(120000);
const logs = []; page.on('console', (m) => { const t = m.text(); if (!/vite/.test(t)) logs.push(m.type() + ': ' + t.slice(0, 200)); }); page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message.slice(0, 400)));
await page.goto('http://127.0.0.1:3001/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.__ready, null, { timeout: 90000 });
const ev = (fn, arg) => page.evaluate(fn, arg);
const log = (name, val) => console.log(name, JSON.stringify(val));
const blurbs = [];
for (const [i] of [0, 1, 2, 3].entries()) {
  // menu: pick level with the real button
  await page.click(`.level-btn[data-level="${i}"]`);
  blurbs.push(await ev(() => ({ active: document.querySelector('.level-btn.active')?.dataset.level, blurb: document.getElementById('level-blurb').textContent })));
  await page.click('#start-btn');
  await page.waitForTimeout(400);
  const start = await ev(() => { const g = window.__game; g.freezeAI(true); g.simulate(0.3); return { level: g.level, levelIndex: g.levelIndex, state: g.state, label: document.getElementById('difficulty-label').textContent, keys: g.keyPositions(), granny: g.grannyState(), diff: { chase: +g.granny().diff.chase.toFixed(2), hearing: +g.granny().diff.hearing.toFixed(2), sight: +g.granny().diff.sight.toFixed(2) } }; });
  log('L' + (i + 1) + ' start', start);

  // Upstairs keys must not be takeable from the floor below.
  const gate = await ev(() => {
    const g = window.__game, w = g.world;
    const k = g.keyPositions().find((q) => q.floor === 'upper'); if (!k) return 'no upper key';
    const stand = [[0, 0.8], [0, -0.8], [0.8, 0], [-0.8, 0]].map(([ox, oz]) => [k.x + ox, k.z + oz]).find(([x, z]) => { const f = w.floorAt(x, z, -7.3 + 1.0, -7.3 - 0.5); return f !== null && Math.abs(f + 7.3) < 0.2 && !w.bodyCollides(x, z, f + 0.04, 0.32); });
    if (!stand) return 'no ground stand spot';
    g.setPlayer(stand[0], stand[1], Math.atan2(-(k.x - stand[0]), -(k.z - stand[1])), 0); g.simulate(0.25);
    const prompt = document.getElementById('prompt').classList.contains('hidden') ? 'HIDDEN' : document.getElementById('prompt-text').textContent;
    const before = g.keysFound; g.interact(); g.simulate(0.05);
    return { key: k.name, promptFromBelow: prompt, keysBefore: before, keysAfter: g.keysFound };
  });
  log('L' + (i + 1) + ' gate', gate);

  // Collect every key: stand next to it on its floor, look at it, press E.
  const picked = [];
  for (let n = 0; n < 3; n++) {
    const r = await ev((n) => {
      const g = window.__game, w = g.world; const k = g.keyPositions().find((q) => !q.collected); if (!k) return 'none left';
      const fy0 = k.floorY;
      const cands = []; for (let a = 0; a < 8; a++) for (const rad of [0.85, 0.7, 1.1]) { const a2 = a * Math.PI / 4; cands.push([k.x + Math.cos(a2) * rad, k.z + Math.sin(a2) * rad]); }
      const stand = cands.find(([x, z]) => { const f = w.floorAt(x, z, fy0 + 1.0, fy0 - 0.5); return f !== null && Math.abs(f - fy0) < 0.25 && w.bodyClearance(x, z, f + 0.04, 0.3, 0, 0) >= 0.29; });
      if (!stand) return { key: k.name, error: 'no stand spot' };
      g.setPlayer(stand[0], stand[1], Math.atan2(-(k.x - stand[0]), -(k.z - stand[1])), 0);
      g.player.footY = fy0; g.player.viewY = fy0; g.player.fallVel = 0; g.player.falling = false; g.simulate(0.25);
      const prompt = document.getElementById('prompt').classList.contains('hidden') ? 'HIDDEN' : document.getElementById('prompt-text').textContent;
      const before = g.keysFound; g.interact(); g.simulate(0.05);
      return { key: k.name, where: k.where, floor: k.floor, prompt, keys: `${before}->${g.keysFound}`, subtitle: document.getElementById('subtitle').textContent };
    }, n);
    picked.push(r);
  }
  log('L' + (i + 1) + ' keys', picked);
  log('L' + (i + 1) + ' afterKeys', await ev(() => ({ keys: window.__game.keysFound, objective: document.getElementById('objective-text').textContent, slots: [...document.querySelectorAll('.key-slot')].map((e) => e.classList.contains('found')) })));

  // Front door and win.
  const door = await ev(() => { const g = window.__game; g.setPlayer(0.6, 3.0, Math.PI, 0); g.simulate(0.25); g.interact(); g.simulate(1.2); return { state: g.state, door: g.exitDoor() }; });
  log('L' + (i + 1) + ' door', door);
  await page.waitForTimeout(3600); await ev(() => window.__game.simulate(0.3));
  const won = await ev(() => { const g = window.__game; const nb = document.getElementById('next-btn'); return { state: g.state, copy: document.getElementById('win-copy').textContent, stats: document.getElementById('win-stats').textContent, nextHidden: nb.classList.contains('hidden'), nextText: nb.textContent, winHidden: document.getElementById('win').classList.contains('hidden') }; });
  log('L' + (i + 1) + ' won', won);

  if (i < 3) {
    await page.click('#next-btn'); await page.waitForTimeout(400);
    const nxt = await ev(() => { const g = window.__game; g.simulate(0.25); return { state: g.state, levelIndex: g.levelIndex, keys: g.keyPositions().map((k) => k.name + '@' + k.floor), keysFound: g.keysFound, label: document.getElementById('difficulty-label').textContent }; });
    log('nextFromL' + (i + 1), nxt);
    await ev(() => { window.__game.quit(); }); await page.waitForTimeout(250);
    // make sure we are back on the menu after quit
    await ev(() => { if (window.__game.state !== 'menu') { window.__game.quit(); } });
  } else {
    await page.click('#win-menu-btn'); await page.waitForTimeout(250);
  }
}
log('blurbs', blurbs);
// win screen shot on last level is not needed; check death stats include level
console.log('LOGS', logs.join(' | ').slice(0, 900));
await browser.close();
