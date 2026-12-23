import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome', args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport:{width:800,height:500} }); page.setDefaultTimeout(120000);
await page.goto('http://127.0.0.1:3001/', {waitUntil:'domcontentloaded', timeout:60000}); await page.waitForFunction(() => window.__ready, null, {timeout:90000});
const out = await page.evaluate(() => {
  const {world} = window.__game; const nav=world.nav;
  const reach=nav.reachablePoints();
  const left=[]; let wc=0; for(let iz=0; iz<nav.nz; iz++) for(let ix=0; ix<nav.nx; ix++){ if(nav.isWalk(ix,iz)&&!nav.isReach(ix,iz)){ const x=nav.cx(ix),z=nav.cz(iz); if(x<-2.5) left.push({x,z}); wc++; } }
  const pairs=[]; for(const p of left){ let bd=1e9, br=null; for(const r of reach){ const d=Math.hypot(r.x-p.x,r.z-p.z); if(d<bd){bd=d;br=r;} } if(bd<3.2) pairs.push({x:+p.x.toFixed(2),z:+p.z.toFixed(2),d:+bd.toFixed(2),rx:+br.x.toFixed(2),rz:+br.z.toFixed(2)}); }
  pairs.sort((a,b)=>a.d-b.d);
  // rows around the door if any z range
  const rows=[]; for(let z=-15; z<=24; z+=0.6){ let row=''; for(let x=-6; x<=-1.2; x+=0.36){ const c=nav.cellOf(x,z); row += nav.isReach(c.ix,c.iz)?'R':nav.isWalk(c.ix,c.iz)?'w':'.'; } if(/R/.test(row)&&/w/.test(row)) rows.push(z.toFixed(1)+' '+row); }
  return {leftCount:left.length, wc, pairs:pairs.slice(0,25), rows};
});
console.log('left',out.leftCount,'unreachableAll',out.wc); console.log('pairs',JSON.stringify(out.pairs)); console.log('mixed rows',out.rows.slice(0,30).join('\n')); await browser.close();
