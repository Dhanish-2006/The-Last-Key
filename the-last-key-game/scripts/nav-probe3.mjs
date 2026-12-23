import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome', args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport:{width:800,height:500} }); page.setDefaultTimeout(120000);
await page.goto('http://127.0.0.1:3001/', {waitUntil:'domcontentloaded', timeout:60000}); await page.waitForFunction(() => window.__ready, null, {timeout:90000});
const out = await page.evaluate(() => {
  const {world} = window.__game; const nav=world.nav; const rows=[];
  let header='      '; for(let x=-15; x<=20; x+=0.72){ header += (Math.abs(x%4)<0.4?'|':' '); } rows.push(header);
  for(let z=-15.2; z<=24.5; z+=0.72){ let row=(z.toFixed(1)).padStart(5)+' '; for(let x=-15.2; x<=20.2; x+=0.72){ const c=nav.cellOf(x,z); row += nav.isReach(c.ix,c.iz)?'#':nav.isWalk(c.ix,c.iz)?'.':' '; } rows.push(row); }
  const keyPts=window.__game.keyPositions().map(k=>{const c=nav.cellOf(k.x,k.z); return {...k, reach:nav.isReach(c.ix,c.iz)};});
  // bounding boxes per connected area sample: list reachable extents by z bands
  const bands={}; for(const p of nav.reachablePoints()){ const k=Math.floor(p.z/4)*4; if(!bands[k]) bands[k]={minX:99,maxX:-99,count:0}; bands[k].minX=Math.min(bands[k].minX,p.x); bands[k].maxX=Math.max(bands[k].maxX,p.x); bands[k].count++; }
  return {rows, keyPts, bands};
});
console.log(out.rows.join('\n')); console.log(JSON.stringify(out.bands)); console.log(JSON.stringify(out.keyPts)); await browser.close();
