import { jsPDF } from 'jspdf';
import { db, slots, missing, type Job, type Unit, type Client, type Photo } from './db';
import { fit, encode } from './photo';

const copy = {
  en: [
    'Air conditioning service',
    'Equipment',
    'Technician',
    'Client approval',
    'Before',
    'After',
    'Nameplate',
    'Overview',
    'Service notes',
    'Service complete',
    'Follow-up required',
    'Pending',
    'Inspection report',
    'Additional photos',
    'Photos',
  ],
  zh: [
    '空调维保报告',
    '设备',
    '技术员',
    '客户签收',
    '保养前',
    '保养后',
    '设备铭牌',
    '全景',
    '维保备注',
    '已保养',
    '需要跟进',
    '待检查',
    '现场巡检记录',
    '补充照片',
    '照片',
  ],
  ms: [
    'Servis penyaman udara',
    'Peralatan',
    'Juruteknik',
    'Pengesahan pelanggan',
    'Sebelum',
    'Selepas',
    'Plat nama',
    'Gambaran keseluruhan',
    'Catatan servis',
    'Diservis',
    'Susulan diperlukan',
    'Belum diperiksa',
    'Laporan pemeriksaan',
    'Foto tambahan',
    'Foto',
  ],
};
let font: string;
async function getFont() {
  if (!font) {
    const data = new Uint8Array(await (await fetch('/NotoSansSC-Regular.ttf')).arrayBuffer());
    const chunks = [];
    for (let i = 0; i < data.length; i += 16384) chunks.push(String.fromCharCode(...data.subarray(i, i + 16384)));
    font = btoa(chunks.join(''));
  }
  return font;
}
async function photoBytes(p: Omit<Photo, 'slotKey'>, budget: number) {
  const file = (await db.blobs.get(p.originalBlobId))!;
  const image = await createImageBitmap(file.data);
  try {
    const marks = JSON.parse(p.annotationsJson);
    let lo = 0,
      hi = 1,
      best: Blob | undefined;
    for (let i = 0; i < 7; i++) {
      const level = i === 0 ? 1 : (lo + hi) / 2;
      const bytes = await encode(fit(image, 280 + level * 1000, marks), 0.36 + 0.54 * level);
      if (bytes.size <= budget) {
        best = bytes;
        lo = level;
        if (level === 1) break;
      } else hi = level;
    }
    const jpeg = best ?? (await encode(fit(image, 240, marks), 0.32));
    return new Uint8Array(await jpeg.arrayBuffer());
  } finally {
    image.close();
  }
}
export async function boundedPdf(build: (budget: number) => Promise<Blob>, limit: number, n: number) {
  let budget = (limit * 0.94) / n;
  for (let i = 0; i < 4; i++) {
    const pdf = await build(budget);
    if (pdf.size <= limit) return pdf;
    budget *= (0.82 * limit) / pdf.size;
  }
  throw Error('Report exceeds the selected size. Choose 10 MB.');
}
export async function report(
  job: Job,
  client: Client,
  units: Unit[],
  photos: Photo[],
  limit: number,
  progress: (s: string) => void,
) {
  if (missing(units, photos).length) throw Error('Complete the missing photos first.');
  const t = copy[job.reportLang];
  const extra = await db.extraPhotos
    .where('unitId')
    .anyOf(units.map((u) => u.id))
    .toArray();
  const fontData = await getFont();
  const pages =
    1 + units.length + units.reduce((n, u) => n + Math.ceil(extra.filter((p) => p.unitId === u.id).length / 4), 0);
  return boundedPdf(
    async (budget) => {
      const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true, putOnlyUsedFonts: true });
      doc.addFileToVFS('Noto.ttf', fontData);
      doc.addFont('Noto.ttf', 'Noto', 'normal');
      doc.setFont('Noto');
      const text = (s: string, x: number, y: number, size = 11, width = 177) => {
        doc.setFontSize(size);
        doc.setTextColor('#173d36');
        doc.text(s, x, y, { maxWidth: width });
      };
      let page = 0;
      function base() {
        if (page++) doc.addPage();
        doc.setFillColor('#143f36');
        doc.rect(0, 0, 210, 24, 'F');
        doc.setTextColor('#ffffff');
        doc.setFontSize(14);
        doc.text('SiteSnap    /    HVAC', 14, 15);
        doc.setFontSize(10);
        doc.text(job.jobCode, 196, 15, { align: 'right' });
        doc.setDrawColor('#ccd8d1');
        doc.line(14, 276, 196, 276);
        text(job.serviceDate + '     /     ' + t[12], 14, 284, 9);
        text(page + ' / ' + pages, 174, 284, 9);
      }
      base();
      text(t[0], 14, 57, 26);
      text(client.name, 14, 83, 20);
      text(client.siteAddress, 14, 102, 12);
      const counts = [
        units.length,
        photos.length + extra.length,
        units.filter((u) => u.conditionStatus === 'Serviced').length,
        units.filter((u) => u.conditionStatus === 'Follow-up').length,
      ];
      [t[1], t[14], t[9], t[10]].forEach((label, i) => {
        const x = 14 + 46 * i;
        doc.setFillColor(i === 0 ? '#d4efb3' : '#eef4f0');
        doc.roundedRect(x, 118, 43, 31, 2, 2, 'F');
        text(String(counts[i]), x + 4, 132, 18);
        text(label, x + 4, 142, 9, 36);
      });
      text(t[2] + '     ' + job.technicianName, 14, 167, 13);
      text(t[3] + '     ' + job.clientSignedName, 14, 187, 13);
      for (const [i, key] of [job.techSigBlobId, job.clientSigBlobId].entries()) {
        const x = 14 + i * 94;
        doc.setFillColor('#f1f5f2');
        doc.roundedRect(x, 207, 87, 48, 3, 3, 'F');
        text(t[2 + i], x + 4, 215, 10, 80);
        if (key)
          doc.addImage(
            new Uint8Array(await (await db.blobs.get(key))!.data.arrayBuffer()),
            'PNG',
            x + 5,
            219,
            76,
            29,
          );
      }
      for (const unit of units) {
        progress('Preparing ' + unit.unitCode + ' · ' + (unit.sortOrder + 1) + ' / ' + units.length);
        const list = [
          ...slots.map((s) => photos.find((p) => p.unitId === unit.id && p.slotKey === s)!),
          ...extra.filter((p) => p.unitId === unit.id),
        ];
        for (let i = 0; i < list.length; i++) {
          const p = list[i],
            idx = i % 4;
          if (idx === 0) {
            base();
            text(unit.unitCode, 14, 43, 21);
            text(unit.locationLabel + '    /    ' + unit.equipmentModel, 14, 54, 11);
            const cond = ['Serviced', 'Follow-up', 'Pending'].indexOf(unit.conditionStatus);
            text(i === 0 ? t[9 + (cond < 0 ? 2 : cond)] : t[13], 137, 42, 11, 59);
            text(t[8], 14, 239, 12);
            text(unit.remarks.replace(/\s+/g, ' ') || '—', 14, 250, 10);
          }
          const x = 14 + (idx % 2) * 94,
            y = 66 + Math.floor(idx / 2) * 83;
          text(i < 4 ? t[4 + i] : t[13] + ' ' + (i - 3), x, y, 11);
          doc.setFillColor('#eef2ef');
          doc.rect(x, y + 4, 88, 66, 'F');
          const scale = Math.min(88 / p.width, 66 / p.height),
            w = p.width * scale,
            h = p.height * scale;
          doc.addImage(await photoBytes(p, budget), 'JPEG', x + (88 - w) / 2, y + 4 + (66 - h) / 2, w, h);
        }
      }
      return doc.output('blob');
    },
    limit,
    photos.length + extra.length,
  );
}
