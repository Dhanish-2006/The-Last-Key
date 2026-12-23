import { chromium } from 'playwright'; import fs from 'fs';
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome', args:['--no-sandbox'] });
const page = await browser.newPage(); await page.goto('http://127.0.0.1:3001/inspect.html');
const data = await page.evaluate(async () => {
  const img = new Image(); img.src = '/textures/granny_face.jpg'; await img.decode();
  const c = document.createElement('canvas'); c.width = 512; c.height = 600; const g = c.getContext('2d');
  g.drawImage(img, 0, 0, 512, 600);
  const d = g.getImageData(0,0,512,600); const p=d.data;
  for(let y=0;y<600;y++) for(let x=0;x<512;x++){ const i=(y*512+x)*4; const r=p[i]/255,gg=p[i+1]/255,b=p[i+2]/255;
    const whiteness = Math.max(1-r, 1-gg, 1-b); let a = Math.max(0, Math.min(1, (0.22 - whiteness) * 3.5)) * 255;
    // radial mask
    const nx=(x-256)/225, ny=(y-300)/275; const rr=Math.sqrt(nx*nx+ny*ny); a *= Math.max(0, Math.min(1, (1.02-rr)*5));
    p[i+3] = Math.min(p[i+3], a); }
  g.putImageData(d,0,0); return c.toDataURL('image/png');
});
fs.writeFileSync('public/textures/granny_face_cut.png', Buffer.from(data.split(',')[1], 'base64')); await browser.close();
