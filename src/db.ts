import Dexie, { type Table } from 'dexie';
import JSZip from 'jszip';

export const slots = ['before', 'after', 'nameplate', 'overview'] as const;
export type Slot = (typeof slots)[number];
export type Client = {
  id: string;
  name: string;
  siteAddress: string;
  contactPerson: string;
  contactPhone: string;
  createdAt: number;
};
export type Job = {
  id: string;
  jobCode: string;
  clientId: string;
  serviceDate: string;
  technicianName: string;
  reportLang: 'en' | 'zh' | 'ms';
  companyLogoBlobId?: string;
  techSigBlobId?: string;
  clientSigBlobId?: string;
  clientSignedName: string;
  updatedAt: number;
};
export type Unit = {
  id: string;
  jobId: string;
  unitCode: string;
  locationLabel: string;
  equipmentModel: string;
  sortOrder: number;
  conditionStatus: string;
  remarks: string;
};
export type Photo = {
  id: string;
  unitId: string;
  slotKey: Slot;
  originalBlobId: string;
  thumbBlobId: string;
  width: number;
  height: number;
  annotationsJson: string;
  capturedAt: number;
};
export type Binary = {
  id: string;
  mimeType: string;
  byteLength: number;
  data: Blob;
  sha256: string;
  createdAt: number;
};
export const uid = () => crypto.randomUUID();
export const db = new Dexie('sitesnap') as Dexie & {
  blobs: Table<Binary, string>;
  clients: Table<Client, string>;
  jobs: Table<Job, string>;
  jobUnits: Table<Unit, string>;
  unitPhotos: Table<Photo, string>;
  extraPhotos: Table<Omit<Photo, 'slotKey'>, string>;
};
db.version(1).stores({
  blobs: 'id,sha256',
  clients: 'id',
  jobs: 'id,&jobCode,clientId,updatedAt',
  jobUnits: 'id,&[jobId+unitCode],jobId,unitCode',
  unitPhotos: 'id,&[unitId+slotKey],unitId',
  extraPhotos: 'id,unitId',
});

export async function binary(data: Blob): Promise<Binary> {
  const digest = await crypto.subtle.digest('SHA-256', await data.arrayBuffer());
  const sha256 = Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, '0')).join('');
  return { id: uid(), data, byteLength: data.size, mimeType: data.type, sha256, createdAt: Date.now() };
}
export function missing(units: Unit[], photos: Photo[]) {
  const filled = new Set(photos.map((p) => p.unitId + ':' + p.slotKey));
  return units.flatMap((unit) =>
    slots.filter((slot) => !filled.has(unit.id + ':' + slot)).map((slot) => ({ unit, slot })),
  );
}
export async function putPhoto(photo: Photo, files: Binary[]) {
  await db.transaction('rw', db.unitPhotos, db.blobs, async () => {
    const prev = await db.unitPhotos.where('[unitId+slotKey]').equals([photo.unitId, photo.slotKey]).first();
    if (prev) await db.blobs.bulkDelete([prev.originalBlobId, prev.thumbBlobId]);
    await db.blobs.bulkPut(files);
    await db.unitPhotos.put({ ...photo, id: prev?.id ?? photo.id });
  });
}
export function makeUnits(jobId: string, count: number): Unit[] {
  return Array.from({ length: count }, (_, i) => ({
    id: uid(),
    jobId,
    unitCode: 'AC-' + String(i + 1).padStart(2, '0'),
    sortOrder: i,
    locationLabel: 'Level ' + (1 + Math.floor(i / 5)) + ' · Room ' + (101 + 100 * Math.floor(i / 5) + (i % 5)),
    equipmentModel: '',
    conditionStatus: 'Pending',
    remarks: '',
  }));
}
export function save(file: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

const tables = ['clients', 'jobs', 'jobUnits', 'unitPhotos', 'extraPhotos'] as const;
async function snapshot() {
  return db.transaction('r', db.tables, async () => ({
    clients: await db.clients.toArray(),
    jobs: await db.jobs.toArray(),
    jobUnits: await db.jobUnits.toArray(),
    unitPhotos: await db.unitPhotos.toArray(),
    extraPhotos: await db.extraPhotos.toArray(),
    blobs: await db.blobs.toArray(),
  }));
}
export async function pack() {
  const zip = new JSZip();
  const { blobs, ...records } = await snapshot();
  for (const b of blobs) zip.file('blobs/' + b.id, await b.data.arrayBuffer());
  zip.file(
    'manifest.json',
    JSON.stringify({ version: 1, ...records, blobs: blobs.map(({ data, ...meta }) => meta) }),
  );
  return zip.generateAsync({ type: 'uint8array' });
}
export async function restore(bytes: ArrayBuffer) {
  const zip = await JSZip.loadAsync(bytes);
  const file = zip.file('manifest.json');
  if (!file) throw Error('Missing manifest');
  const data = JSON.parse(await file.async('string')) as Awaited<ReturnType<typeof snapshot>> & { version: number };
  if (data.version !== 1 || !data.jobs.length) throw Error('Unsupported or empty snapshot');
  const keys = new Set<string>();
  for (const b of data.blobs) {
    if (!/^[a-f0-9-]{36}$/.test(b.id)) throw Error('Invalid file ID');
    const raw = await zip.file('blobs/' + b.id)?.async('arraybuffer');
    if (!raw || raw.byteLength !== b.byteLength) throw Error('Missing image data');
    b.data = new Blob([raw], { type: b.mimeType });
    if ((await binary(b.data)).sha256 !== b.sha256) throw Error('Image checksum mismatch');
    keys.add(b.id);
  }
  const clients = new Set(data.clients.map((c) => c.id)),
    jobs = new Set(data.jobs.map((j) => j.id)),
    units = new Set(data.jobUnits.map((u) => u.id));
  if (
    data.jobs.some(
      (j) =>
        !clients.has(j.clientId) ||
        [j.techSigBlobId, j.clientSigBlobId, j.companyLogoBlobId].some((k) => k && !keys.has(k)),
    ) ||
    data.jobUnits.some((u) => !jobs.has(u.jobId)) ||
    data.unitPhotos.some((p) => !slots.includes(p.slotKey))
  )
    throw Error('Invalid job references');
  for (const p of [...data.unitPhotos, ...data.extraPhotos]) {
    if (
      !units.has(p.unitId) ||
      !keys.has(p.originalBlobId) ||
      !keys.has(p.thumbBlobId) ||
      !Array.isArray(JSON.parse(p.annotationsJson))
    )
      throw Error('Invalid photo references');
  }
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) await table.clear();
    for (const name of [...tables, 'blobs'] as const) await db.table(name).bulkAdd(data[name]);
  });
  return data.jobs.sort((a, b) => b.updatedAt - a.updatedAt)[0].id;
}
