import 'fake-indexeddb/auto';
import { afterEach, test, expect } from 'vitest';
import JSZip from 'jszip';
import { db, uid, binary, missing, makeUnits, putPhoto, pack, restore, slots, type Slot } from '../src/db';
import { point } from '../src/photo';
import { boundedPdf } from '../src/pdf';
afterEach(async () => {
  for (const table of db.tables) await table.clear();
});
const units = makeUnits('job', 25);
function row(unitId: string, slotKey: Slot) {
  return {
    id: uid(),
    unitId,
    slotKey,
    originalBlobId: 'original',
    thumbBlobId: 'thumb',
    width: 400,
    height: 300,
    annotationsJson: '[]',
    capturedAt: 1,
  };
}
test('exact location of the missing required view', () => {
  const photos = units.flatMap((u) => slots.map((s) => row(u.id, s)));
  photos.splice(65, 1);
  expect(missing(units, [...photos, photos[64]])).toEqual([{ unit: units[16], slot: 'after' }]);
});
test('compound indexes prevent duplicate slots and duplicate asset codes', async () => {
  await db.jobUnits.add(units[0]);
  await expect(db.jobUnits.add({ ...units[0], id: uid() })).rejects.toThrow();
  const p = row(units[0].id, 'before');
  await putPhoto(p, []);
  await putPhoto({ ...p, id: uid(), width: 999 }, []);
  expect(await db.unitPhotos.count()).toBe(1);
  expect((await db.unitPhotos.get(p.id))?.width).toBe(999);
  await expect(db.unitPhotos.add({ ...p, id: uid() })).rejects.toThrow();
});
test('normalization is invariant across resizes and clamps outside drags', () => {
  expect(point(90, 45, 360, 180)).toEqual(point(300, 150, 1200, 600));
  expect(point(-1, 201, 100, 200)).toEqual({ x: 0, y: 1 });
});
test('retry uses final package size and refuses oversized files', async () => {
  const budgets: number[] = [];
  const out = await boundedPdf(
    async (b) => {
      budgets.push(b);
      return new Blob([new Uint8Array(budgets.length === 1 ? 501 : 499)]);
    },
    500,
    2,
  );
  expect(out.size).toBe(499);
  expect(budgets[1]).toBeLessThan(budgets[0]);
  await expect(boundedPdf(async () => new Blob(['oversize']), 2, 1)).rejects.toThrow();
});
test('snapshot restores original bytes and annotations, rejects corruption before changing local data', async () => {
  const a = await binary(new Blob(['image'], { type: 'image/jpeg' })),
    b = await binary(new Blob(['thumb']));
  const photo = {
    ...row(units[0].id, 'before'),
    originalBlobId: a.id,
    thumbBlobId: b.id,
    annotationsJson: '[{"kind":"Circle","a":{"x":0,"y":0},"b":{"x":1,"y":1}}]',
  };
  await db.clients.add({
    id: 'client',
    name: '示例',
    contactPerson: '',
    contactPhone: '',
    siteAddress: '',
    createdAt: 1,
  });
  await db.jobs.add({
    id: 'job',
    clientId: 'client',
    serviceDate: '2026-01-01',
    clientSignedName: '',
    technicianName: 'Alex',
    jobCode: 'HV',
    reportLang: 'zh',
    updatedAt: 1,
  });
  await db.jobUnits.add(units[0]);
  await putPhoto(photo, [a, b]);
  const bytes = Uint8Array.from(await pack()).buffer;
  await db.unitPhotos.clear();
  await db.blobs.clear();
  await restore(bytes);
  expect((await db.blobs.get(a.id))?.sha256).toEqual(a.sha256);
  expect(await (await db.blobs.get(a.id))!.data.text()).toEqual('image');
  expect(await db.unitPhotos.get(photo.id)).toEqual(photo);
  const zip = await JSZip.loadAsync(bytes);
  zip.file('blobs/' + a.id, 'xxxxx');
  await expect(restore(await zip.generateAsync({ type: 'arraybuffer' }))).rejects.toThrow('checksum');
  expect(await db.unitPhotos.count()).toBe(1);
});
