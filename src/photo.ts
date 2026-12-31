import { binary, db, uid, slots, makeUnits, type Job, type Slot, type Photo, type Binary } from './db';

export type Point = { x: number; y: number };
export type Mark = { a: Point; b: Point; kind: 'Arrow' | 'Box' | 'Circle' | 'Text'; text?: string };
const clamp = (n: number) => Math.max(0, Math.min(n, 1));
export const point = (x: number, y: number, w: number, h: number) => ({ x: clamp(x / w), y: clamp(y / h) });
export function paint(c: HTMLCanvasElement, img: CanvasImageSource, marks: Mark[]) {
  const g = c.getContext('2d')!,
    w = c.width,
    h = c.height;
  g.drawImage(img, 0, 0, w, h);
  const size = Math.max(w, h) * 0.008;
  g.lineCap = 'round';
  g.strokeStyle = g.fillStyle = '#e12a16';
  g.lineWidth = size;
  g.font = 'bold ' + size * 6 + 'px sans-serif';
  for (const m of marks) {
    const x = m.a.x * w,
      y = m.a.y * h,
      dx = (m.b.x - m.a.x) * w,
      dy = (m.b.y - m.a.y) * h;
    g.beginPath();
    if (m.kind === 'Box') g.rect(x, y, dx, dy);
    if (m.kind === 'Circle')
      g.ellipse(x + dx / 2, y + dy / 2, Math.abs(dx / 2), Math.abs(dy / 2), 0, 0, 2 * Math.PI);
    if (m.kind === 'Text') g.fillText(m.text ?? '', x, y);
    if (m.kind === 'Arrow') {
      g.moveTo(x, y);
      g.lineTo(x + dx, y + dy);
      for (const side of [-0.5, 0.5]) {
        const angle = Math.atan2(dy, dx) + side;
        g.moveTo(x + dx, y + dy);
        g.lineTo(x + dx - size * 5 * Math.cos(angle), y + dy - size * 5 * Math.sin(angle));
      }
    }
    g.stroke();
  }
}
export function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d', { willReadFrequently: true });
  return c;
}
export function fit(img: ImageBitmap, max: number, marks: Mark[] = []) {
  const s = Math.min(1, max / Math.max(img.width, img.height)),
    c = canvas(Math.max(1, Math.round(img.width * s)), Math.max(1, Math.round(img.height * s)));
  paint(c, img, marks);
  return c;
}
export async function encode(c: HTMLCanvasElement, q = 0.86, mime = 'image/jpeg') {
  const compressed = atob(c.toDataURL(mime, q).split(',')[1]);
  const bytes = new Uint8Array(compressed.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = compressed.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}
export async function prepare(data: Blob, unitId: string, slotKey: Slot) {
  const img = await createImageBitmap(data);
  try {
    const [original, thumb] = await Promise.all([binary(data), encode(fit(img, 360)).then(binary)]);
    const photo: Photo = {
      id: uid(),
      unitId,
      slotKey,
      originalBlobId: original.id,
      thumbBlobId: thumb.id,
      width: img.width,
      height: img.height,
      annotationsJson: '[]',
      capturedAt: Date.now(),
    };
    return { photo, files: [original, thumb] };
  } finally {
    img.close();
  }
}

export async function demoImage(code: string, key: Slot) {
  const c = canvas(840, 540),
    g = c.getContext('2d')!;
  function panel(x: number, y: number, w: number, h: number, color: string | CanvasGradient, r = 0) {
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.fill();
  }
  function label(text: string, x: number, y: number, size: number, color = '#203137') {
    g.font = 'bold ' + size + 'px Arial';
    g.fillStyle = color;
    g.fillText(text, x, y);
  }
  const grad = (y: number, h: number, a: string, b: string) => {
    const l = g.createLinearGradient(0, y, 0, y + h);
    l.addColorStop(0, a);
    l.addColorStop(1, b);
    return l;
  };
  panel(0, 0, 840, 540, grad(0, 540, '#a6b7b5', '#e3e0d5'));
  if (key === 'nameplate') {
    panel(65, 45, 710, 450, '#f3f3ed', 12);
    label('SPLIT TYPE AIR CONDITIONER', 105, 118, 36);
    panel(104, 142, 625, 4, '#242f31');
    for (const [i, fields] of [
      ['UNIT', code],
      ['MODEL', 'HV–24 INVERTER'],
      ['RATED INPUT', '1.52 kW'],
      ['SUPPLY', '230 V   50 Hz'],
    ].entries()) {
      label(fields[0], 105, 198 + i * 56, 25);
      label(fields[1], 410, 198 + i * 56, 27);
    }
    for (let i = 0; i < 110; i++) panel(106 + i * 4, 398, 1 + ((i * 17) % 3), 54, '#16212b');
    label('R32', 615, 445, 44);
  } else {
    if (key === 'overview') {
      panel(0, 0, 840, 540, grad(0, 510, '#d0c8b5', '#f6f2e8'));
      panel(0, 0, 840, 28, '#847f73');
      panel(0, 30, 840, 8, '#fff');
      panel(0, 320, 840, 220, '#9c8e78');
      panel(0, 335, 840, 205, '#6d888d');
      for (let i = 0; i < 8; i++) panel(i * 135, 330, 12, 230, '#ede6d8');
      g.translate(163, 32);
      g.scale(0.62, 0.62);
    }
    const open = key === 'before';
    g.shadowColor = '#1a262c6e';
    g.shadowBlur = 32;
    g.shadowOffsetY = 22;
    panel(53, 132, 734, 271, '#b9c3c4', 37);
    g.shadowColor = 'transparent';
    panel(58, 127, 724, 255, grad(120, 250, '#f8faf9', '#d3d9da'), 32);
    panel(85, 315, 667, 61, '#263538', 15);
    for (let i = 1; i <= 4; i++) panel(99, 315 + i * 11, 640, 4, '#708688');
    if (open) {
      panel(87, 137, 665, 169, '#223233', 6);
      for (let i = 0; i < 2; i++) {
        panel(95 + i * 330, 145, 320, 150, '#80837e');
        for (let k = 0; k < 60; k++) panel(98 + i * 330 + k * 5.2, 148, 2, 144, '#454e49');
        for (let k = 0; k < 10; k++) panel(97 + i * 330, 150 + k * 15, 314, 2, '#bab7a9');
        for (let k = 0; k < 3; k++) panel(100 + i * 330 + k * 104, 144, 6, 155, '#c6cabe');
      }
      panel(55, 45, 728, 100, grad(45, 100, '#fcfdf9', '#c7cecd'), 17);
    } else {
      panel(53, 111, 733, 209, grad(110, 213, '#fefefe', '#dce1e2'), 30);
      label('22°', 680, 238, 38, '#76958d');
      label('INVERTER', 104, 285, 14, '#92a3a2');
      panel(87, 295, 662, 2, '#b4c1c4');
    }
    panel(85, 342, 668, 18, grad(342, 18, '#ecefed', '#959f9e'), 6);
    if (key !== 'overview') {
      panel(55, 457, 174, 45, '#263937', 7);
      label(code + '   /   HVAC', 75, 487, 21, 'white');
    }
  }
  return encode(c, 0.94);
}
export async function loadDemo() {
  const existing = await db.jobs.where('jobCode').equals('HV-2048').first();
  if (existing) return existing.id;
  const client = {
    id: uid(),
    name: 'Meridian House',
    siteAddress: 'Jalan Sentral, Kuala Lumpur',
    contactPerson: 'Alex Tan',
    contactPhone: '',
    createdAt: Date.now(),
  };
  const job: Job = {
    id: uid(),
    jobCode: 'HV-2048',
    clientId: client.id,
    serviceDate: '2026-10-18',
    technicianName: 'Sam Lee',
    reportLang: 'en',
    clientSignedName: 'Alex Tan',
    updatedAt: Date.now(),
  };
  const prior = { ...job, id: uid(), jobCode: 'HV-1906', serviceDate: '2026-07-18', updatedAt: job.updatedAt - 1 };
  const units = makeUnits(job.id, 25).map((u) => ({
    ...u,
    equipmentModel: 'HV-24 Inverter',
    conditionStatus: 'Serviced',
  }));
  units.push({ ...units[16], id: uid(), jobId: prior.id });
  const photos: Photo[] = [],
    files: Binary[] = [];
  for (const u of units) {
    await Promise.all(
      slots.map(async (slot) => {
        if (u.jobId === job.id && u.unitCode === 'AC-17' && slot === 'after') return;
        const item = await prepare(await demoImage(u.unitCode, slot), u.id, slot);
        photos.push(item.photo);
        files.push(...item.files);
      }),
    );
  }
  await db.transaction('rw', db.tables, async () => {
    await db.clients.add(client);
    await db.jobs.bulkAdd([prior, job]);
    await db.jobUnits.bulkAdd(units);
    await db.blobs.bulkAdd(files);
    await db.unitPhotos.bulkAdd(photos);
  });
  return job.id;
}
