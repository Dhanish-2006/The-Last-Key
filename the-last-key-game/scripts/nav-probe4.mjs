import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome', args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport:{width:800,height:500} }); page.setDefaultTimeout(120000);
await page.goto('http://127.0.0.1:3001/', {waitUntil:'domcontentloaded', timeout:60000}); await page.waitForFunction(() => window.__ready, null, {timeout:90000});
const out = await page.evaluate(() => {
  const {world} = window.__game; const nav=world.nav; const cands=[[-5.2,6.5],[-5.8,8.2],[-4.5,5.5],[-6.3,7.2],[-4.2,7.8],[5.5,-3.5],[6.2,-1.0],[1,-3.5],[3.0,-3.0],[6.5,2.0],[-5.5,2.5],[-3.5,-3.0],[0.5,-3.8],[10,-10],[15.45,-8.45],[12,-12],[18,-6.5]];
  const res=cands.map(([x,z])=>{const c=nav.cellOf(x,z); const n=nav.nearest(x,z); return {x,z,reach:nav.isReach(c.ix,c.iz),walk:nav.isWalk(c.ix,c.iz),nearest:[+n.x.toFixed(2),+n.z.toFixed(2)],surf:+(world.surfaceAt(x,z,2.8)+7.3).toFixed(2), bodyCol:world.bodyCollides(x,z,-7.3,0.3)};});
  // reachable center candidates along z for each region: list centroid sample every .72 row with x range
  const rows=[]; for(let z=-15; z<=10; z+=0.72){ let min=99,max=-99,count=0; for(let x=-15; x<=20; x+=0.36){const c=nav.cellOf(x,z); if(nav.isReach(c.ix,c.iz)){min=Math.min(min,x);max=Math.max(max,x);count++;}} if(count) rows.push([+z.toFixed(1),+min.toFixed(1),+max.toFixed(1),count]); }
  return {res, rows};
});
for(const r of out.res) console.log(JSON.stringify(r)); console.log('ROWS', JSON.stringify(out.rows)); await browser.close();
