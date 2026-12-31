import { test, expect } from '@playwright/test';
import { readFileSync, mkdirSync, statSync } from 'node:fs';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
test('offline cold launch, complete AC-17, annotate, sign and deliver 3 reports', async ({
  page,
  context,
  browser,
}) => {
  const out = 'test-results/delivery';
  mkdirSync(out, { recursive: true });
  await page.goto('/');
  await expect(page.getByText('Offline ready')).toBeVisible();
  await context.setOffline(true);
  await page.close();
  const p = await context.newPage();
  p.on('pageerror', (e) => console.error(e.message));
  p.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text());
  });
  await p.goto('/');
  const shot = (name: string) => p.screenshot({ path: out + '/' + name + '.png', fullPage: true });
  await shot('welcome');
  await p.getByText('Load demo job').click();
  await expect(p.getByText('99 / 100')).toBeVisible({ timeout: 30000 });
  await p.getByText('1 missing · AC-17 / After').click();
  await expect(p.locator('#slot-after')).toBeFocused();
  await shot('desktop');
  await p.setViewportSize({ width: 390, height: 840 });
  await shot('mobile');
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await p.setViewportSize({ width: 1440, height: 1120 });
  const payload = await p.evaluate(async () => {
    const img = document.querySelector<HTMLImageElement>('#slot-overview img')!;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = 1000;
    c.height = 640;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0, 1000, 640);
    return c.toDataURL('image/jpeg', 0.95).split(',')[1];
  });
  await p
    .getByLabel('Upload after')
    .setInputFiles({ name: 'ac17.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(payload, 'base64') });
  await expect(p.getByText('All photos complete')).toBeVisible();
  await p.getByRole('button', { name: 'Edit after' }).click();
  await expect(p.getByText('Previous visit')).toBeVisible();
  await expect(p.locator('dialog canvas')).not.toHaveAttribute('width', '300');
  const stroke = async (x: number, y: number, x2: number, y2: number) => {
    const pad = p.locator('dialog canvas');
    await pad.scrollIntoViewIfNeeded();
    const b = (await pad.boundingBox())!;
    await p.mouse.move(b.x + x * b.width, b.y + y * b.height);
    await p.mouse.down();
    await p.mouse.move(b.x + x2 * b.width, b.y + y2 * b.height, { steps: 10 });
    await p.mouse.up();
  };
  await stroke(0.25, 0.18, 0.76, 0.48);
  await p.getByLabel('Arrow', { exact: true }).click();
  await stroke(0.8, 0.73, 0.57, 0.46);
  await shot('editor');
  await p.getByText('Save notes').click();
  await expect(p.locator('#slot-after i')).toHaveText('2');
  for (const who of ['Technician', 'Client']) {
    await p.getByText(who + ' signature').click();
    if (who === 'Technician') {
      await stroke(0.21, 0.66, 0.33, 0.29);
      await stroke(0.33, 0.29, 0.45, 0.75);
      await stroke(0.45, 0.75, 0.72, 0.55);
    } else {
      await stroke(0.25, 0.35, 0.66, 0.43);
      await stroke(0.42, 0.38, 0.34, 0.69);
      await stroke(0.34, 0.69, 0.73, 0.53);
    }
    await p.getByText('Save signature').click();
    await expect(p.locator('dialog')).toHaveCount(0);
  }
  await p.getByLabel('Service notes').fill('滤网已清洗，排水正常。');
  await p.getByLabel('Service notes').blur();
  await shot('complete');
  for (const [lang, title] of [
    ['zh', '空调维保报告'],
    ['ms', 'Servis penyaman udara'],
    ['en', 'Air conditioning service'],
  ]) {
    await p.getByLabel('Report language').selectOption(lang);
    await expect(p.getByLabel('Report language')).toHaveValue(lang);
    const wait = p.waitForEvent('download', { timeout: 45000 });
    await p.getByText('Export PDF').click();
    const file = out + '/' + lang + '.pdf';
    await (await wait).saveAs(file);
    const bytes = statSync(file).size;
    expect(bytes).toBeLessThanOrEqual(5_000_000);
    const loading = getDocument({ data: new Uint8Array(readFileSync(file)) });
    const pdf = await loading.promise;
    console.log(lang, bytes, pdf.numPages);
    expect(pdf.numPages).toBe(26);
    for (let i = 1; i <= 26; i++) {
      const pg = await pdf.getPage(i);
      const text = (await pg.getTextContent()).items.map((v) => ('str' in v ? v.str : '')).join('');
      expect(text).toContain(i === 1 ? title : 'AC-' + String(i - 1).padStart(2, '0'));
      if (i === 18) expect(text).toContain('滤网已清洗');
      const ops = await pg.getOperatorList();
      expect(ops.fnArray.filter((v) => v === OPS.paintImageXObject).length).toBeGreaterThanOrEqual(i === 1 ? 2 : 4);
    }
    await loading.destroy();
  }
  const wait = p.waitForEvent('download');
  await p.getByLabel('Export snapshot').click();
  const file = out + '/demo.sitesnap.zip';
  await (await wait).saveAs(file);
  const other = await browser.newContext();
  const q = await other.newPage();
  await q.goto('http://127.0.0.1:4175');
  await q.locator('input[accept=".zip"]').setInputFiles(file);
  await expect(q.getByText('All photos complete')).toBeVisible();
  await q.getByText('AC-17', { exact: true }).first().click();
  await expect(q.locator('#slot-after i')).toHaveText('2');
  await other.close();
});

test('new offline work order, extra photos and repeated captures do not fill other slots', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  await expect(page.getByText('Offline ready')).toBeVisible();
  await context.setOffline(true);
  await page.getByRole('button', { name: 'New job', exact: true }).click();
  await page.getByLabel('New client').fill('Harbor Centre');
  await page.getByLabel('Job code').fill('HV-0100');
  await page.getByLabel('Technician').fill('Lee');
  await page.getByLabel('Units', { exact: true }).fill('2');
  await page.getByRole('button', { name: 'Create job' }).click();
  await expect(page.getByText('0 / 8', { exact: true })).toBeVisible();
  await page.locator('.extras input').setInputFiles('public/icon-192.png');
  await expect(page.locator('.extras img')).toBeVisible();
  await expect(page.getByText('0 / 8', { exact: true })).toBeVisible();
  await page.getByLabel('Upload before').setInputFiles('public/icon-192.png');
  await expect(page.getByText('1 / 8', { exact: true })).toBeVisible();
  await page.getByLabel('Upload before').setInputFiles('public/icon-512.png');
  await expect(page.getByRole('status')).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('1 / 8', { exact: true })).toBeVisible();
  await expect(page.getByText('Export PDF')).toBeDisabled();
  await expect(page.locator('.extras img')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});
