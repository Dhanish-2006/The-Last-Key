import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome', args:['--no-sandbox','--disable-dev-shm-usage'] });
const page = await browser.newPage({ viewport:{width:1280,height:720} });
await page.goto('http://127.0.0.1:3001/', {waitUntil:'domcontentloaded', timeout:60000}); await page.waitForTimeout(500);
const out = await page.evaluate(() => {
  const title=document.querySelector('.title'), inner=document.querySelector('.menu-inner');
  const h=()=>[Math.round(title.getBoundingClientRect().height), Math.round(document.querySelector('.menu-copy').getBoundingClientRect().height), Math.round(inner.getBoundingClientRect().height)];
  const res={initial:h()};
  inner.style.display='block'; res.block=h();
  inner.style.justifyContent='flex-start'; inner.style.display='flex'; res.flexStart=h();
  inner.style.justifyContent='center'; inner.style.height='auto'; res.heightAuto=h();
  inner.style.justifyContent='center'; inner.style.height=''; inner.style.overflow='hidden'; res.overflowHidden=h();
  inner.style.overflow=''; const r=inner.getBoundingClientRect(); res.innerRect=[r.x,r.y,r.width,r.height]; res.absChildren=[...inner.children].map(c=>({cls:c.className, pos:getComputedStyle(c).position, h:c.getBoundingClientRect().height}));
  return res;
});
console.log(JSON.stringify(out,null,1));
await browser.close();
