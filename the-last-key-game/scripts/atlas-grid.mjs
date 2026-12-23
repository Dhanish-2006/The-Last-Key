import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome', args:['--no-sandbox'] });
const page = await browser.newPage({viewport:{width:1024,height:1024}});
await page.setContent(`<body style="margin:0;background:#000"><div style="position:relative;width:1024px;height:1024px"><img src="http://127.0.0.1:3001/textures/granny_body.png" style="width:1024px;height:1024px;display:block"><svg width="1024" height="1024" style="position:absolute;inset:0">${[0,128,256,384,512,640,768,896,1024].map(v=>`<line x1="${v}" y1="0" x2="${v}" y2="1024" stroke="cyan" stroke-opacity=".7"/><line x1="0" y1="${v}" x2="1024" y2="${v}" stroke="yellow" stroke-opacity=".7"/><text x="${v+3}" y="14" fill="cyan" font-size="14" font-weight="bold">${v}</text><text x="3" y="${v+14}" fill="yellow" font-size="14" font-weight="bold">${v}</text>`).join('')}</svg></div></body>`);
await page.waitForTimeout(500);
await page.screenshot({path:'/tmp/atlas_grid.png'});
await browser.close();
