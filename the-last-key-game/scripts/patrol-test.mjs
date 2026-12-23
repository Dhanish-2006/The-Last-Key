import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome', args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport:{width:800,height:500} }); page.setDefaultTimeout(120000);
const logs=[]; page.on('pageerror', e => logs.push('PAGEERROR: '+e.message.slice(0,300)));
await page.goto('http://127.0.0.1:3001/', {waitUntil:'domcontentloaded', timeout:60000}); await page.waitForFunction(() => window.__ready, null, {timeout:90000});
await page.evaluate(() => { window.__game.start('normal'); window.__game.setPlayer(5.5, 2.5, Math.PI/2, 0); window.__game.player.crouching=true; });
for (let t=0;t<40;t+=2){ const r=await page.evaluate(() => { window.__game.simulate(2.0); const g=window.__game.grannyState(); return {...g, gameState: window.__game.state, x:+g.x.toFixed(2), z:+g.z.toFixed(2)}; }); console.log('t+'+(t+2), JSON.stringify(r)); if(r.gameState!=='playing') break; }
console.log(logs.join('|')); await browser.close();
