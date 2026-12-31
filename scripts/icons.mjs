import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'chrome' : undefined });
const page = await browser.newPage();
for (const size of [192, 512]) {
  const icon = await page.evaluate((size) => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    g.fillStyle = '#143f36';
    g.fillRect(0, 0, size, size);
    g.translate(size / 2, size / 2);
    g.scale(size / 100, size / 100);
    g.strokeStyle = '#c2f38b';
    g.lineCap = 'round';
    g.lineWidth = 5;
    for (let i = 0; i < 6; i++) {
      g.rotate(Math.PI / 3);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -35);
      g.moveTo(-10, -28);
      g.lineTo(0, -19);
      g.lineTo(10, -28);
      g.stroke();
    }
    return c.toDataURL().split(',')[1];
  }, size);
  writeFileSync('public/icon-' + size + '.png', Buffer.from(icon, 'base64'));
}
await browser.close();
