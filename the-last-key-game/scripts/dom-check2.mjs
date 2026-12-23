import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome', args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport:{width:1280,height:720} }); page.setDefaultTimeout(120000);
await page.goto('http://127.0.0.1:3001/', {waitUntil:'domcontentloaded', timeout:60000});
await page.waitForFunction(() => window.__ready, null, {timeout:90000});
await page.addStyleTag({content:'* { font-family: Georgia, serif !important; }'});
const out = await page.evaluate(() => { const q=s=>{const el=document.querySelector(s), r=el.getBoundingClientRect(), c=getComputedStyle(el); return {s, h:r.height, y:r.y, lh:c.lineHeight, fs:c.fontSize, disp:c.display, mh:c.minHeight, ff:c.fontFamily};}; const before=[q('.title'),q('.menu-copy'),q('.menu-kicker')]; document.querySelector('link[href="/fonts/fonts.css"]').remove(); const after=[q('.title'),q('.menu-copy'),q('.menu-kicker')]; return {before,after,check:document.fonts.check('900 100px "Cinzel Decorative"')}; });
console.log(JSON.stringify(out,null,1));
await browser.close();
