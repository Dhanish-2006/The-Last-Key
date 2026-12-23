import { chromium } from 'playwright';
import fs from 'fs';
const src = fs.readFileSync('public/textures/granny_face.jpg').toString('base64');
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome', args:['--no-sandbox','--disable-dev-shm-usage'] });
const page = await browser.newPage();
await page.setContent('<canvas id="c" width="1024" height="1024"></canvas>');
const dataUrl = await page.evaluate(async (src) => {
  const img = new Image(); img.src = 'data:image/jpeg;base64,' + src; await img.decode();
  const c = document.getElementById('c'), x = c.getContext('2d');
  // source crop around the face (image is 760x900)
  const sx=95, sy=165, sw=615, sh=700;
  const dw=920, dh=920*sh/sw, dx=(1024-dw)/2, dy=52;
  x.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
  // soft oval alpha mask (keep face, drop white background and strips)
  x.globalCompositeOperation = 'destination-in';
  const cx=512, cy=518, rx=402, ry=482;
  const g = x.createRadialGradient(cx, cy, 0, cx, cy, 1);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.9, 'rgba(0,0,0,1)'); g.addColorStop(0.98, 'rgba(0,0,0,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.save(); x.translate(cx, cy); x.scale(rx, ry); x.translate(-cx, -cy);
  x.fillStyle = g; x.fillRect(0, 0, 1024, 1024); x.restore();
  return c.toDataURL('image/png');
}, src);
fs.writeFileSync('public/textures/granny_face_mask.png', Buffer.from(dataUrl.split(',')[1], 'base64'));
console.log('wrote', fs.statSync('public/textures/granny_face_mask.png').size);
await browser.close();
