import { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Snowflake,
  ArrowDownToLine,
  Upload,
  Plus,
  Check,
  CheckCircle2,
  Camera,
  ArrowRight,
  TriangleAlert,
  PenLine,
  FileDown,
  HardDrive,
  ChevronDown,
  ImagePlus,
  NotebookPen,
} from 'lucide-react';
import { registerSW } from 'virtual:pwa-register';
import {
  db,
  missing,
  slots,
  putPhoto,
  save,
  restore,
  pack,
  makeUnits,
  uid,
  type Job,
  type Slot,
  type Photo,
} from './db';
import { loadDemo, prepare } from './photo';
import { Picture, Editor, Modal, Signature } from './editor';
import './style.css';

registerSW({ immediate: true });
const labels = { before: 'Before', after: 'After', nameplate: 'Nameplate', overview: 'Overview' };
const today = () => new Date().toISOString().slice(0, 10);
function App() {
  const [ready, setReady] = useState(false);
  const [active, setActive] = useState(localStorage.getItem('job') || '');
  const [selected, setSelected] = useState('');
  const [focus, setFocus] = useState<Slot>();
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [size, setSize] = useState(5);
  const [modal, setModal] = useState<'new' | 'tech' | 'client' | 'edit'>();
  const [editing, setEditing] = useState<Photo>();
  const input = useRef<HTMLInputElement>(null);
  const jobs = useLiveQuery(() => db.jobs.orderBy('updatedAt').reverse().toArray(), []);
  const job = jobs?.find((j) => j.id === active) ?? jobs?.[0];
  const clients = useLiveQuery(() => db.clients.toArray(), []) ?? [];
  const client = clients.find((c) => c.id === job?.clientId);
  const data = useLiveQuery(async () => {
    if (!job) return;
    const units = await db.jobUnits.where('jobId').equals(job.id).sortBy('sortOrder');
    const ids = units.map((u) => u.id);
    return {
      units,
      photos: await db.unitPhotos.where('unitId').anyOf(ids).toArray(),
      extras: await db.extraPhotos.where('unitId').anyOf(ids).toArray(),
      jobId: job.id,
    };
  }, [job?.id]);
  const units = data?.units ?? [],
    photos = data?.photos ?? [];
  const unit = units.find((u) => u.id === selected) ?? units[0];
  const gaps = missing(units, photos);
  const previous = useLiveQuery(async () => {
    if (!job || !unit || !editing) return;
    const past = jobs!
      .filter((j) => j.clientId === job.clientId && j.serviceDate < job.serviceDate)
      .sort((a, b) => b.serviceDate.localeCompare(a.serviceDate));
    for (const item of past) {
      const u = await db.jobUnits.where('[jobId+unitCode]').equals([item.id, unit.unitCode]).first();
      if (u) return db.unitPhotos.where('[unitId+slotKey]').equals([u.id, editing.slotKey]).first();
    }
  }, [job?.id, unit?.id, editing?.id]);
  useEffect(() => {
    navigator.serviceWorker?.ready.then(() => setReady(true));
  }, []);
  function select(id: string) {
    localStorage.setItem('job', id);
    setActive(id);
    setSelected('');
    setFocus(undefined);
    setModal(undefined);
    setMessage('');
  }
  async function run(title: string, task: () => Promise<void>) {
    setBusy(title);
    setMessage('');
    try {
      await task();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not complete request');
    } finally {
      setBusy('');
    }
  }
  function openUnit(id: string, slot?: Slot) {
    setSelected(id);
    setFocus(slot);
    requestAnimationFrame(() => {
      const node = document.getElementById(slot ? 'slot-' + slot : 'workspace');
      node?.scrollIntoView({ block: 'nearest' });
      if (slot) node?.focus({ preventScroll: true });
    });
  }
  function importFile(file?: File) {
    if (!file || busy) return;
    if (
      jobs?.length &&
      !confirm('Replace all local work orders with this snapshot? Export a backup first if needed.')
    )
      return;
    void run('Checking snapshot', async () => select(await restore(await file.arrayBuffer())));
  }
  async function upload(file: File | undefined, slot?: Slot) {
    if (!file || !unit) return;
    await run('Saving photo', async () => {
      const { photo, files } = await prepare(file, unit.id, slot ?? 'overview');
      if (slot) await putPhoto(photo, files);
      else {
        const { slotKey, ...extra } = photo;
        await db.transaction('rw', db.blobs, db.extraPhotos, async () => {
          await db.blobs.bulkAdd(files);
          await db.extraPhotos.add(extra);
        });
      }
      setFocus(undefined);
    });
  }
  const close = () => {
    setModal(undefined);
    setMessage('');
  };
  const total = units.length * 4;
  return (
    <div
      className="app"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        importFile(e.dataTransfer.files[0]);
      }}
    >
      <header>
        <nav>
          <div className="brand">
            <i>
              <Snowflake size={24} />
            </i>
            SiteSnap
          </div>
          <span className="offline">
            <HardDrive />
            {ready ? 'Offline ready' : 'Caching…'}
          </span>
          <div className="actions">
            <input
              ref={input}
              hidden
              type="file"
              accept=".zip"
              onChange={(e) => {
                importFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button aria-label="Import snapshot" onClick={() => input.current?.click()}>
              <Upload />
              <span>Import</span>
            </button>
            {job && (
              <button
                aria-label="Export snapshot"
                onClick={() =>
                  run('Packing snapshot', async () =>
                    save(
                      new Blob([new Uint8Array(await pack())], { type: 'application/zip' }),
                      'backup.sitesnap.zip',
                    ),
                  )
                }
              >
                <ArrowDownToLine />
                <span>Snapshot</span>
              </button>
            )}
            <button className="solid" aria-label="New job" onClick={() => setModal('new')}>
              <Plus />
              <span>New job</span>
            </button>
          </div>
        </nav>
      </header>
      <main>
        {jobs && !jobs.length && (
          <section className="welcome">
            <div>
              <div className="eyebrow">HVAC / Field service</div>
              <h1>
                One visit.
                <br />
                One signed report.
              </h1>
              <p>Capture every unit, mark the repairs and hand over a PDF. Everything stays on this device.</p>
              <button
                className="solid"
                onClick={() => run('Preparing 25 units', async () => select(await loadDemo()))}
              >
                Load demo job <ArrowRight />
              </button>
              <button onClick={() => setModal('new')}>Start a new job</button>
            </div>
            <div className="ticket">
              <Snowflake size={58} />
              <h2>Meridian House</h2>
              <p>HV-2048 · 25 units</p>
              <div className="grid grid-cols-5 gap-2">
                {Array.from({ length: 25 }, (_, i) => (
                  <i key={i} className={i === 16 ? 'miss' : ''}>
                    {i === 16 ? '17' : <Check />}
                  </i>
                ))}
              </div>
            </div>
          </section>
        )}
        {job && client && unit && data?.jobId === job.id && (
          <>
            <section className="title row">
              <div>
                <div className="eyebrow">
                  <select aria-label="Work order" value={job.id} onChange={(e) => select(e.target.value)}>
                    {jobs?.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.jobCode}
                      </option>
                    ))}
                  </select>
                  <ChevronDown /> / HVAC SERVICE
                </div>
                <h1>{client.name}</h1>
                <p>
                  {client.siteAddress} · {job.serviceDate} · {job.technicianName}
                </p>
              </div>
              <div className="exports">
                <select
                  aria-label="Report language"
                  value={job.reportLang}
                  onChange={(e) => db.jobs.update(job.id, { reportLang: e.target.value as Job['reportLang'] })}
                >
                  <option value="en">English</option>
                  <option value="zh">中文</option>
                  <option value="ms">Bahasa Melayu</option>
                </select>
                <select aria-label="PDF limit" value={size} onChange={(e) => setSize(+e.target.value)}>
                  <option value={5}>5 MB</option>
                  <option value={10}>10 MB</option>
                </select>
                <button
                  className="solid"
                  disabled={!!gaps.length}
                  onClick={() =>
                    run('Preparing PDF', async () => {
                      const { report } = await import('./pdf');
                      const pdf = await report(job, client, units, photos, size * 1000000, setBusy);
                      save(pdf, job.jobCode + '-' + job.reportLang + '.pdf');
                    })
                  }
                >
                  <FileDown />
                  Export PDF
                </button>
              </div>
            </section>
            <div className="summary">
              <div>
                <div className="row">
                  <strong>Required photos</strong>
                  <strong>
                    {total - gaps.length} / {total}
                  </strong>
                </div>
                <progress max={total} value={total - gaps.length} />
              </div>
              {gaps.length ? (
                <button className="warning" onClick={() => openUnit(gaps[0].unit.id, gaps[0].slot)}>
                  <TriangleAlert />
                  {gaps.length} missing · {gaps[0].unit.unitCode} / {labels[gaps[0].slot]} <ArrowRight />
                </button>
              ) : (
                <strong className="good">
                  <CheckCircle2 /> All photos complete
                </strong>
              )}
            </div>
            <div className="board">
              <aside>
                <div className="row">
                  <h2>Units</h2>
                  <small>{units.length} total</small>
                </div>
                <div className="units">
                  {units.map((u) => (
                    <button
                      key={u.id}
                      aria-current={u.id === unit.id}
                      className={gaps.some((g) => g.unit.id === u.id) ? 'missing' : ''}
                      onClick={() => openUnit(u.id)}
                    >
                      {u.unitCode}
                    </button>
                  ))}
                </div>
                <p>Sign-off</p>
                {(['tech', 'client'] as const).map((k) => (
                  <button className="sign" key={k} onClick={() => setModal(k)}>
                    {job[k === 'tech' ? 'techSigBlobId' : 'clientSigBlobId'] ? <CheckCircle2 /> : <PenLine />}
                    {k === 'tech' ? 'Technician' : 'Client'} signature
                  </button>
                ))}
              </aside>
              <section id="workspace" key={unit.id}>
                <div className="row unit-title">
                  <div>
                    <h2>
                      {unit.unitCode} <span>{unit.locationLabel}</span>
                    </h2>
                  </div>
                  <select
                    aria-label="Condition"
                    value={unit.conditionStatus}
                    onChange={(e) => db.jobUnits.update(unit.id, { conditionStatus: e.target.value })}
                  >
                    {['Pending', 'Serviced', 'Follow-up'].map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                </div>
                <div className="photos">
                  {slots.map((slot, i) => {
                    const photo = photos.find((p) => p.unitId === unit.id && p.slotKey === slot);
                    const picker = (
                      <input
                        type="file"
                        aria-label={'Upload ' + slot}
                        accept="image/*"
                        onChange={(e) => {
                          void upload(e.target.files?.[0], slot);
                          e.target.value = '';
                        }}
                      />
                    );
                    return (
                      <article
                        key={slot}
                        id={'slot-' + slot}
                        tabIndex={-1}
                        className={focus === slot ? 'focus' : ''}
                      >
                        <div className="row">
                          <strong>
                            <span>0{i + 1}</span>
                            {labels[slot]}
                          </strong>
                          {photo ? <label>Replace{picker}</label> : <small>Required</small>}
                        </div>
                        {photo ? (
                          <button
                            className="picture"
                            aria-label={'Edit ' + slot}
                            onClick={() => {
                              setEditing(photo);
                              setModal('edit');
                            }}
                          >
                            <Picture file={photo.thumbBlobId} />
                            <i>
                              <NotebookPen />
                              {JSON.parse(photo.annotationsJson).length || ''}
                            </i>
                          </button>
                        ) : (
                          <label className="blank">
                            <Camera />
                            Add photo{picker}
                          </label>
                        )}
                      </article>
                    );
                  })}
                </div>
                <div className="notes">
                  <label>
                    Location
                    <input
                      defaultValue={unit.locationLabel}
                      maxLength={30}
                      onBlur={(e) => db.jobUnits.update(unit.id, { locationLabel: e.target.value })}
                    />
                  </label>
                  <label>
                    Model
                    <input
                      defaultValue={unit.equipmentModel}
                      maxLength={32}
                      onBlur={(e) => db.jobUnits.update(unit.id, { equipmentModel: e.target.value })}
                    />
                  </label>
                </div>
                <label>
                  Service notes
                  <textarea
                    maxLength={110}
                    defaultValue={unit.remarks}
                    placeholder="Record work completed or follow-up needed"
                    onBlur={(e) => db.jobUnits.update(unit.id, { remarks: e.target.value })}
                  />
                </label>
                <div className="extras">
                  {data.extras
                    .filter((p) => p.unitId === unit.id)
                    .map((p) => (
                      <Picture key={p.id} file={p.thumbBlobId} />
                    ))}
                  <label>
                    <ImagePlus />
                    Extra photo
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        void upload(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </section>
            </div>
          </>
        )}
      </main>
      {modal === 'new' && (
        <Modal title="New service job" close={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const values = new FormData(e.currentTarget);
              const field = (k: string) => String(values.get(k) ?? '').trim();
              void run('Creating job', async () => {
                const clientId = field('client') || uid(),
                  id = uid();
                const j: Job = {
                  id,
                  clientId,
                  jobCode: field('code'),
                  serviceDate: field('date'),
                  reportLang: 'en',
                  technicianName: field('tech'),
                  clientSignedName: '',
                  updatedAt: Date.now(),
                };
                if (!j.jobCode || !j.technicianName || (!field('client') && !field('name')))
                  throw Error('Enter client, code and technician.');
                await db.transaction('rw', db.tables, async () => {
                  if (!field('client'))
                    await db.clients.add({
                      id: clientId,
                      name: field('name'),
                      siteAddress: field('address'),
                      contactPerson: '',
                      contactPhone: '',
                      createdAt: Date.now(),
                    });
                  await db.jobs.add(j);
                  await db.jobUnits.bulkAdd(makeUnits(id, +field('count')));
                });
                select(id);
              });
            }}
          >
            {clients.length > 0 && (
              <label>
                Existing client
                <select name="client">
                  <option value="">Create a new client</option>
                  {clients.map((c) => (
                    <option value={c.id} key={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              New client
              <input name="name" maxLength={36} />
            </label>
            <label>
              New site address
              <input name="address" maxLength={75} />
            </label>
            <div className="notes">
              <label>
                Job code
                <input required name="code" maxLength={18} />
              </label>
              <label>
                Service date
                <input required type="date" name="date" defaultValue={today()} />
              </label>
              <label>
                Technician
                <input required name="tech" maxLength={32} />
              </label>
              <label>
                Units
                <input name="count" type="number" min="1" max="100" defaultValue="1" required />
              </label>
            </div>
            {message && <p role="alert">{message}</p>}
            <button className="solid" disabled={!!busy}>
              Create job
            </button>
          </form>
        </Modal>
      )}
      {modal === 'edit' && editing && <Editor close={close} photo={editing} previous={previous} />}
      {(modal === 'client' || modal === 'tech') && job && (
        <Signature job={job} client={modal === 'client'} close={close} />
      )}
      {busy && (
        <div className="busy" role="status">
          {busy}…
        </div>
      )}
      {message && !modal && (
        <button className="toast" role="alert" onClick={() => setMessage('')}>
          {message} ×
        </button>
      )}
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
