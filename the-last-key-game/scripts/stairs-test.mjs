import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 400 } }); page.setDefaultTimeout(180000);
const errs = []; page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
await page.goto('http://127.0.0.1:3001/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.__ready, null, { timeout: 120000 });
const out = await page.evaluate(() => {
  const g = window.__game; const F = -7.3, U = F + 6.16; const res = []; let fail = 0;
  const ok = (cond, msg) => { res.push((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fail++; };
  // ---- Test 1: chase up the stairs. Player stands on the upper landing; Granny starts on the ground floor. ----
  g.quit(); g.start('normal', 0); g.lowQuality(); g.freezeAI(true);
  g.setPlayer(8.15, -13.5, 0, 0); g.player.footY = U; g.player.viewY = U; g.player.crouching = true;
  g.setGranny(3.0, -3.0, 'chase'); g.granny().lastKnown = g.player.pos.clone(); g.granny().lastKnown.y = U;
  g.freezeAI(false); g.player.hidden = true; // hearing is off, she must walk to the last known spot
  let maxY = F, arrived = false, tArrive = -1;
  for (let i = 0; i < 160; i++) {
    g.simulate(0.1); const s = g.grannyState(); maxY = Math.max(maxY, s.y);
    if (!arrived && s.y > U - 0.3 && Math.hypot(s.x - 8.15, s.z + 13.5) < 2.2) { arrived = true; tArrive = (i + 1) * 0.1; }
    if (g.state !== 'playing') break;
  }
  const s1 = g.grannyState();
  ok(maxY > U - 0.35, `granny climbed to the upper floor (max foot height ${(maxY - F).toFixed(2)} / ${(U - F).toFixed(2)})`);
  ok(arrived, `granny reached the upper landing area in ${tArrive.toFixed(1)}s (now at ${s1.x.toFixed(2)},${(s1.y - F).toFixed(2)},${s1.z.toFixed(2)} state=${s1.state})`);
  // ---- Test 2: she catches the player on the upper floor ----
  g.quit(); g.start('normal', 0); g.freezeAI(true);
  g.setPlayer(8.15, -13.5, 0, 0); g.player.footY = U; g.player.viewY = U; g.player.hidden = false; g.player.crouching = false;
  g.setGranny(8.15, -11.5, 'chase', U); g.granny().lastKnown = g.player.pos.clone(); g.granny().lastKnown.y = U;
  g.freezeAI(false);
  g.simulate(1.6);
  ok(g.state !== 'playing', `player upstairs is caught when granny is next to them (state=${g.state})`);
  // ---- Test 3: she climbs down the stairs to chase a player on the ground floor ----
  g.quit(); g.start('normal', 0); g.freezeAI(true);
  g.setPlayer(4.5, -8.0, 0, 0); g.player.footY = F; g.player.viewY = F; g.player.hidden = false; g.player.crouching = false;
  g.setGranny(8.15, -13.3, 'chase', U); g.granny().lastKnown = g.player.pos.clone(); g.granny().lastKnown.y = F;
  g.freezeAI(false);
  let minY = U, caught = false;
  for (let i = 0; i < 160; i++) { g.simulate(0.1); const s = g.grannyState(); minY = Math.min(minY, s.y); if (g.state !== 'playing') { caught = true; break; } }
  ok(minY < F + 0.4, `granny walked down the stairs to the ground floor (min foot height ${(minY - F).toFixed(2)})`);
  ok(caught, `player on the ground floor is caught after she comes down (state=${g.state})`);
  // ---- Test 4: patrol route on level 2 uses the stairs ----
  g.quit(); g.start('normal', 1); g.freezeAI(true);
  g.setPlayer(1.15, 2.15, 0, 0); g.player.footY = F; g.player.viewY = F; g.player.hidden = true; g.player.crouching = true;
  g.granny().wait = 0; g.freezeAI(false);
  let upperSeen = 0, groundSeen = 0;
  for (let i = 0; i < 900; i++) { g.simulate(0.1); const s = g.grannyState(); if (s.y > U - 0.3) upperSeen++; else if (s.y < F + 0.4) groundSeen++; }
  ok(upperSeen > 50 && groundSeen > 50, `level 2 patrol walks both floors (upper samples ${upperSeen}, ground samples ${groundSeen})`);
  // ---- Test 5: hearing on the upper floor ----
  g.quit(); g.start('normal', 0); g.freezeAI(true);
  g.setPlayer(8.15, -13.2, 0, 0); g.player.footY = U; g.player.viewY = U; g.player.hidden = true; g.player.crouching = false;
  g.setGranny(8.15, -8.0, 'patrol', U); g.granny().wait = 0;
  g.freezeAI(false); g.simulate(0.05); g.forceSeen();
  g.simulate(0.2);
  ok(g.grannyState().state === 'investigate' || g.grannyState().state === 'chase', `granny hears the player on the upper floor (state=${g.grannyState().state})`);
  res.push('FAILS=' + fail);
  return res;
});
console.log(out.join('\n')); console.log(errs.join('\n'));
await browser.close();
