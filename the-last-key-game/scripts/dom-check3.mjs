import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome', args:['--no-sandbox','--disable-dev-shm-usage'] });
const page = await browser.newPage({ viewport:{width:1280,height:720} });
await page.goto('http://127.0.0.1:3001/', {waitUntil:'domcontentloaded', timeout:60000}); await page.waitForTimeout(500);
const out = await page.evaluate(() => {
  const info = (el) => { const c=getComputedStyle(el), r=el.getBoundingClientRect(); return {rect:[r.x,r.y,r.width,r.height].map(v=>Math.round(v*10)/10), offsetH:el.offsetHeight, scrollH:el.scrollHeight, flexGrow:c.flexGrow, flexShrink:c.flexShrink, flexBasis:c.flexBasis, pos:c.position, height:c.height, minH:c.minHeight, maxH:c.maxHeight, overflow:c.overflow, display:c.display, alignSelf:c.alignSelf, fs:c.fontSize, lh:c.lineHeight, white:c.whiteSpace}; };
  const title=document.querySelector('.title'), inner=document.querySelector('.menu-inner');
  const before={title:info(title), inner:info(inner), copy:info(document.querySelector('.menu-copy'))};
  title.style.cssText += ';flex:0 0 auto!important;height:auto!important;min-height:100px!important;line-height:1.1!important;';
  const afterTitle={title:info(title), inner:info(inner)};
  inner.style.cssText += ';justify-content:flex-start!important;';
  const afterInner={title:info(title), inner:info(inner)};
  return {before, afterTitle, afterInner, innerStyle:inner.getAttribute('style'), titleStyle:title.getAttribute('style'), sheets:[...document.styleSheets].map(s=>s.href)};
});
console.log(JSON.stringify(out,null,1));
await page.screenshot({path:'/tmp/dom_check3.png', timeout:60000}).catch(e=>console.log('shot err', e.message.slice(0,100)));
await browser.close();
