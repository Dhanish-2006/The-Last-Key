import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1000, height: 600 } }); page.setDefaultTimeout(120000);
const errs = []; page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message)); page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
await page.goto('http://127.0.0.1:3001/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.__ready && window.__game, null, { timeout: 180000 });
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
// menu slider present
ok(await page.locator('#music-vol').count() === 1, 'menu music slider exists');
const r0 = await page.evaluate(() => ({ val: document.getElementById('music-vol').value, label: document.getElementById('music-vol-val').textContent }));
ok(r0.val === '60' && r0.label === '60%', `menu slider default 60 (${r0.val}, ${r0.label})`);
await page.locator('#start-btn').click({ timeout: 60000 });
await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 30000 });
await page.waitForFunction(() => { const a = window.__game.audio, m = a && a.music; return m && m.readyState >= 2; }, null, { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(1500);
const m1 = await page.evaluate(() => { const a = window.__game.audio; return { has: !!a.music, src: a.music && a.music.src, paused: a.music && a.music.paused, vol: a.music && a.music.volume, t: a.music && a.music.currentTime, dur: a.music && a.music.duration, loop: a.music && a.music.loop, err: a.music && a.music.error && a.music.error.code }; });
console.log('music', JSON.stringify(m1));
ok(m1.has && m1.paused === false, 'music started on game start');
ok(m1.loop === true, 'music loops');
ok(m1.t > 0.2, `music time is advancing (t=${m1.t})`);
ok(Number.isFinite(m1.dur) && m1.dur > 30, `music loaded, duration ${m1.dur}s (err=${m1.err})`);
// catch scream decoded
await page.waitForFunction(() => !!window.__game.audio.catchBuffer, null, { timeout: 20000 }).catch(() => {});
const cb = await page.evaluate(() => { const a = window.__game.audio; return a.catchBuffer ? { dur: a.catchBuffer.duration, ch: a.catchBuffer.numberOfChannels, rate: a.catchBuffer.sampleRate } : null; });
console.log('catchBuffer', JSON.stringify(cb));
ok(cb && cb.dur > 0.3, `catch sound decoded (${cb && cb.dur.toFixed(2)}s)`);
// spy on buffer sources, then trigger catch
await page.evaluate(() => {
  const g = window.__game, a = g.audio; window.__starts = [];
  const orig = a.ctx.createBufferSource.bind(a.ctx);
  a.ctx.createBufferSource = () => { const s = orig(); const st = s.start.bind(s); s.start = (...args) => { window.__starts.push(s.buffer === a.catchBuffer ? 'CATCH' : 'other'); return st(...args); }; return s; };
  g.freezeAI(true); g.setGranny(g.player.pos.x + 0.4, g.player.pos.z + 0.4, 'chase'); g.freezeAI(false);
  for (let i = 0; i < 60 && g.state === 'playing'; i++) g.simulate(0.05);
});
const st = await page.evaluate(() => ({ state: window.__game.state, starts: window.__starts }));
console.log('after catch', JSON.stringify(st));
ok(['dying', 'dead'].includes(st.state) && st.starts.includes('CATCH'), 'catch sound plays when Granny catches the player');
// sliders: pause menu
await page.evaluate(() => { window.__game.quit(); window.__game.start('normal', 0); });
await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 30000 });
await page.waitForTimeout(300);
await page.evaluate(() => window.__game.pause());
await page.waitForTimeout(300);
const p1 = await page.evaluate(() => ({ paused: window.__game.audio.music.paused, vis: !document.getElementById('pause').classList.contains('hidden'), pval: document.getElementById('pause-music-vol').value }));
ok(p1.vis && p1.paused === true, 'music pauses in the pause menu');
ok(p1.pval === '60', `pause slider shows current volume (${p1.pval})`);
// drag pause slider to 25
await page.locator('#pause-music-vol').evaluate((el) => { el.value = '25'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
const v1 = await page.evaluate(() => ({ vol: window.__game.audio.musicVol, mv: window.__game.audio.music.volume, l1: document.getElementById('music-vol-val').textContent, l2: document.getElementById('pause-music-vol-val').textContent, s1: document.getElementById('music-vol').value, ls: localStorage.getItem('granny.music.volume') }));
console.log('volume 25', JSON.stringify(v1));
ok(Math.abs(v1.vol - 0.25) < 1e-6 && Math.abs(v1.mv - 0.25) < 1e-6, 'slider sets music volume to 0.25');
ok(v1.l1 === '25%' && v1.l2 === '25%' && v1.s1 === '25', 'both sliders and labels stay in sync');
ok(v1.ls === '0.25', 'volume saved to localStorage');
await page.locator('#pause-music-vol').evaluate((el) => { el.value = '100'; el.dispatchEvent(new Event('input', { bubbles: true })); });
const v2 = await page.evaluate(() => ({ vol: window.__game.audio.musicVol, mv: window.__game.audio.music.volume }));
ok(Math.abs(v2.vol - 1) < 1e-6 && Math.abs(v2.mv - 1) < 1e-6, 'slider can raise music volume to 1.0');
await page.locator('#pause-music-vol').evaluate((el) => { el.value = '25'; el.dispatchEvent(new Event('input', { bubbles: true })); });
// resume -> music plays again
await page.evaluate(() => window.__game.resume());
await page.waitForTimeout(900);
const p2 = await page.evaluate(() => ({ state: window.__game.state, paused: window.__game.audio.music.paused, t: window.__game.audio.music.currentTime }));
ok(p2.state === 'playing' && p2.paused === false, `music resumes with the game (t=${p2.t.toFixed(2)})`);
// reload: saved volume restored
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__ready && window.__game, null, { timeout: 180000 });
const r1 = await page.evaluate(() => ({ vol: window.__game.audio.musicVol, val: document.getElementById('music-vol').value, label: document.getElementById('music-vol-val').textContent }));
ok(Math.abs(r1.vol - 0.25) < 1e-6 && r1.val === '25' && r1.label === '25%', `saved volume restored after reload (${r1.val}, ${r1.label})`);
await page.locator('#start-btn').click({ timeout: 60000 });
await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 30000 });
await page.waitForTimeout(1200);
const m2 = await page.evaluate(() => { const a = window.__game.audio; return { paused: a.music.paused, mv: a.music.volume, t: a.music.currentTime }; });
ok(m2.paused === false && Math.abs(m2.mv - 0.25) < 1e-6 && m2.t > 0.2, `music starts at saved volume after reload (vol=${m2.mv}, t=${m2.t.toFixed(2)})`);
await page.evaluate(() => window.__game.quit());
await page.waitForTimeout(200);
const q1 = await page.evaluate(() => ({ paused: window.__game.audio.music.paused, t: window.__game.audio.music.currentTime }));
ok(q1.paused === true, `music stops at main menu (t=${q1.t})`);
console.log('console/page errors:', errs.length ? errs.join(' | ') : 'none');
console.log('FAILS=' + fails);
await browser.close();
