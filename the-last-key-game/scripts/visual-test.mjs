import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome', args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport:{width:1280,height:720} }); page.setDefaultTimeout(120000);
const logs=[]; page.on('console', m => { const t=m.text(); if(!/vite/.test(t) && m.type()==='error') logs.push('ERR: '+t.slice(0,220)); }); page.on('pageerror', e => logs.push('PAGEERROR: '+e.message.slice(0,300)));
await page.goto('http://127.0.0.1:3001/', {waitUntil:'domcontentloaded', timeout:60000}); await page.waitForFunction(() => window.__ready, null, {timeout:90000});
const shot = async (name) => { await page.waitForTimeout(3600); await page.screenshot({path:'/tmp/v_'+name+'.png', timeout:120000}); console.log('shot', name); };
await page.evaluate(() => window.__game.lowQuality());
await page.evaluate(() => { const g=window.__game; g.freezeAI(true); g.start('normal'); document.getElementById('intro-caption').classList.add('hidden'); });
await page.evaluate(() => { window.__game.simulate(0.15); });
await shot('door');
// Granny standing in hall, facing camera
await page.evaluate(() => { const g=window.__game; g.setPlayer(2.0, 3.3, Math.PI, 0.03); g.setGranny(2.0, 0.55, 'patrol'); g.granny().angle=0; g.granny().group.rotation.y=0; g.simulate(0.25); });
await shot('granny');
// Granny chasing with bat raised, a bit closer
await page.evaluate(() => { const g=window.__game; g.freezeAI(false); g.setPlayer(2.0, 3.5, Math.PI, 0.02); g.setGranny(2.0, -0.4, 'chase'); g.simulate(0.5); g.freezeAI(true); });
await shot('chase');
// Key close-up in red room
await page.evaluate(() => { const g=window.__game; const k=g.keyPositions()[1]; const n=g.world.nav.nearest(k.x-1.2, k.z+1.4); g.setPlayer(n.x, n.z, Math.atan2(-(k.x-n.x), -(k.z-n.z)), -0.15); g.simulate(0.3); });
await shot('key');
// Jumpscare overlay
await page.evaluate(() => { document.getElementById('jumpscare').classList.remove('hidden'); });
await page.waitForTimeout(900);
await page.screenshot({path:'/tmp/v_jumpscare.png', timeout:120000}); console.log('shot jumpscare');
await page.evaluate(() => { document.getElementById('jumpscare').classList.add('hidden'); });
console.log(logs.join('\n'));
await browser.close();
