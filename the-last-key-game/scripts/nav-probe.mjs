import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome', args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport:{width:800,height:500} }); page.setDefaultTimeout(120000);
await page.goto('http://127.0.0.1:3001/', {waitUntil:'domcontentloaded', timeout:60000});
await page.waitForFunction(() => window.__ready, null, {timeout:90000});
const out = await page.evaluate(() => {
  const {world} = window.__game; const nav=world.nav; const F=-7.3;
  const grid=[];
  for(let z=-9; z<=5; z+=0.36){ let row=''; for(let x=-6; x<=-1.6; x+=0.36){ const c=nav.cellOf(x,z); row += nav.isReach(c.ix,c.iz)?'R':nav.isWalk(c.ix,c.iz)?'w':'.'; } grid.push(z.toFixed(1)+' '+row); }
  // boundary transitions: reachable cell neighbors that are walkable but not reach
  const edges=[]; for(let iz=1;iz<nav.nz-1;iz++) for(let ix=1;ix<nav.nx-1;ix++){ if(!nav.isReach(ix,iz)) continue; for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){ const nx=ix+dx,nz=iz+dz; if(nav.isWalk(nx,nz)&&!nav.isReach(nx,nz)){ edges.push({x:+nav.cx(nx).toFixed(2),z:+nav.cz(nz).toFixed(2)}); } } }
  const uniq=[]; const seen=new Set(); for(const e of edges){ const k=e.x.toFixed(1)+','+e.z.toFixed(1); if(!seen.has(k)){seen.add(k);uniq.push(e);} }
  // floor heights along candidate door lines
  const probes=[]; for(const z of [-9,-8,-7,-6.5,-6,-5.5,-5,-4.5,-4,-3,-2]){ probes.push({z, f_m4:world.floorAt(-4,z), f_m35:world.floorAt(-3.5,z), f_m32:world.floorAt(-3.2,z), f_m3:world.floorAt(-3.0,z), f_m28:world.floorAt(-2.8,z), f_m24:world.floorAt(-2.4,z)}); }
  return {grid, edges:uniq.slice(0,40), probes};
});
console.log(out.grid.join('\n')); console.log('EDGES', JSON.stringify(out.edges)); console.log('PROBES'); for(const p of out.probes) console.log(JSON.stringify(p)); await browser.close();
