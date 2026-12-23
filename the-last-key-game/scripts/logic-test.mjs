import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome', args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport:{width:960,height:540} }); page.setDefaultTimeout(120000);
const logs=[]; page.on('console', m => { const t=m.text(); if(!/vite/.test(t)) logs.push(m.type()+': '+t.slice(0,220)); }); page.on('pageerror', e => logs.push('PAGEERROR: '+e.message.slice(0,400)));
await page.goto('http://127.0.0.1:3001/', {waitUntil:'domcontentloaded', timeout:60000}); await page.waitForFunction(() => window.__ready, null, {timeout:90000});
const ev = (fn, arg) => page.evaluate(fn, arg);
const log = (name, val) => console.log(name, JSON.stringify(val));
// --- start frozen ---
await ev(() => { window.__game.freezeAI(true); window.__game.start('normal'); });
await ev(() => window.__game.simulate(0.3));
log('started', await ev(() => ({state: window.__game.state, p:[window.__game.player.pos.x, window.__game.player.pos.z]})));
// --- movement toward locked door ---
await page.keyboard.down('w'); await ev(() => window.__game.simulate(2.0)); await page.keyboard.up('w');
log('walkIntoDoor', await ev(() => { const p=window.__game.player; return {x:+p.pos.x.toFixed(2), z:+p.pos.z.toFixed(2), foot:+p.footY.toFixed(2)}; }));
// prompt on door
log('doorPrompt', await ev(() => ({text: document.getElementById('prompt').classList.contains('hidden') ? 'HIDDEN' : document.getElementById('prompt-text').textContent, sense: document.getElementById('key-sense-text').textContent})));
// rattling door uses interact -> nothing should happen
await ev(() => window.__game.interact());
log('doorRattle', await ev(() => ({state: window.__game.state, keys: window.__game.keysFound, subtitle: document.getElementById('subtitle').textContent})));
// --- sideways movement ---
await ev(() => window.__game.setPlayer(0.5, 0.5, -Math.PI/2, 0));
await page.keyboard.down('w'); await ev(() => window.__game.simulate(1.0)); await page.keyboard.up('w');
log('walkEast', await ev(() => { const p=window.__game.player; return {x:+p.pos.x.toFixed(2), z:+p.pos.z.toFixed(2)}; }));
// --- collect keys ---
for (let i=0;i<3;i++) {
  const r = await ev((i) => { const g=window.__game; const k=g.keyPositions()[i]; const n=g.world.nav.nearest(k.x, k.z+1.0); g.setPlayer(n.x, n.z, Math.atan2(-(k.x-n.x), -(k.z-n.z)), 0); g.simulate(0.25); const prompt=document.getElementById('prompt-text').textContent; g.interact(); g.simulate(0.05); return {key:k.name, stand:[+n.x.toFixed(2),+n.z.toFixed(2)], prompt, keys:g.keysFound, state:g.state, subtitle:document.getElementById('subtitle').textContent}; }, i);
  log('collect'+i, r);
}
log('afterKeys', await ev(() => ({keys:window.__game.keysFound, objective:document.getElementById('objective-text').textContent, slots:[...document.querySelectorAll('.key-slot')].map(e=>e.classList.contains('found')), sense:document.getElementById('key-sense-text').textContent, door:window.__game.exitDoor()})));
// --- go to door and escape ---
await ev(() => window.__game.setPlayer(0.6, 3.0, Math.PI, 0));
await ev(() => window.__game.simulate(0.25));
log('unlockPrompt', await ev(() => ({text: document.getElementById('prompt-text').textContent, hidden: document.getElementById('prompt').classList.contains('hidden')})));
await ev(() => { window.__game.interact(); window.__game.simulate(1.2); });
log('escaping', await ev(() => ({state:window.__game.state, door:window.__game.exitDoor(), grannyVisible:window.__game.granny().group.visible})));
await page.waitForTimeout(3600); await ev(() => window.__game.simulate(0.3));
log('won', await ev(() => ({state:window.__game.state, winHidden:document.getElementById('win').classList.contains('hidden'), stats:document.getElementById('win-stats').textContent, hudHidden:document.getElementById('hud').classList.contains('hidden')})));
// --- play again & death ---
await page.click('#again-btn'); await page.waitForTimeout(300); await ev(() => window.__game.simulate(0.2));
log('again', await ev(() => ({state:window.__game.state, keys:window.__game.keysFound, granny:window.__game.grannyState(), door:window.__game.exitDoor()})));
await ev(() => { const g=window.__game; g.freezeAI(false); g.setPlayer(2.5, 0.5, Math.PI/2, 0); g.setGranny(1.2, 0.5, 'chase'); g.simulate(0.05); });
log('preChase', await ev(() => ({state:window.__game.state, granny:window.__game.grannyState()})));
await ev(() => window.__game.simulate(0.8));
log('dying', await ev(() => ({state:window.__game.state, jsHidden:document.getElementById('jumpscare').classList.contains('hidden')})));
await page.waitForTimeout(1900);
log('dead', await ev(() => ({state:window.__game.state, deathHidden:document.getElementById('death').classList.contains('hidden'), copy:document.getElementById('death-copy').textContent, stats:document.getElementById('death-stats').textContent, hudHidden:document.getElementById('hud').classList.contains('hidden')})));
console.log('LOGS', logs.join(' | ').slice(0,800));
await browser.close();
