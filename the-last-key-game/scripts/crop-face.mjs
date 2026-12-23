import { chromium } from 'playwright';
import fs from 'fs';
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome', args:['--no-sandbox'] });
const page = await browser.newPage();
await page.goto('http://127.0.0.1:3001/inspect.html');
const data = await page.evaluate(async () => {
  const img = new Image(); img.src = '/textures/granny_body.png'; await img.decode();
  const c = document.createElement('canvas'); c.width = 760; c.height = 900; const g = c.getContext('2d');
  // sharpen + upscale crop of the face region from the character atlas
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.translate(760, 900); g.rotate(Math.PI); g.drawImage(img, 406, 409, 116, 118, 0, 0, 760, 900);
  return c.toDataURL('image/jpeg', 0.93);
});
fs.writeFileSync('public/textures/granny_face.jpg', Buffer.from(data.split(',')[1], 'base64'));
await browser.close();
