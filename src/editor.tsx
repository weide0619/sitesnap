import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Circle, Square, MoveUpRight, Type, Undo2, X } from 'lucide-react';
import { db, binary, type Photo, type Job } from './db';
import { fit, point, paint, encode, type Mark, type Point } from './photo';
import { useLiveQuery } from 'dexie-react-hooks';

export function Picture({ file }: { file: string }) {
  const blob = useLiveQuery(() => db.blobs.get(file), [file]);
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob.data);
    setUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return url ? <img alt="" src={url} /> : null;
}
export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} onCancel={close}>
      <div className="row">
        <h2>{title}</h2>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
function pos(e: PointerEvent<HTMLCanvasElement>) {
  const box = e.currentTarget.getBoundingClientRect();
  return point(e.clientX - box.left, e.clientY - box.top, box.width, box.height);
}
export function Editor({ photo, close, previous }: { photo: Photo; close: () => void; previous?: Photo }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [marks, setMarks] = useState<Mark[]>(JSON.parse(photo.annotationsJson));
  const [kind, setKind] = useState<Mark['kind']>('Circle');
  const [text, setText] = useState('');
  const [img, setImg] = useState<ImageBitmap>();
  const start = useRef<Point | undefined>(undefined);
  useEffect(() => {
    let cancelled = false,
      bitmap: ImageBitmap;
    db.blobs.get(photo.originalBlobId).then(async (b) => {
      bitmap = await createImageBitmap(b!.data);
      if (cancelled) {
        bitmap.close();
        return;
      }
      const sized = fit(bitmap, 1200);
      ref.current!.width = sized.width;
      ref.current!.height = sized.height;
      setImg(bitmap);
    });
    return () => {
      cancelled = true;
      bitmap?.close();
    };
  }, [photo.originalBlobId]);
  useEffect(() => {
    if (img && ref.current) paint(ref.current, img, marks);
  }, [img, marks]);
  const draw = (e: PointerEvent<HTMLCanvasElement>, done = false) => {
    if (!start.current || !img) return;
    const next = [...marks, { kind, a: start.current, b: pos(e), text }];
    paint(e.currentTarget, img, next);
    if (done) {
      start.current = undefined;
      setMarks(next);
    }
  };
  return (
    <Modal title="Photo notes" close={close}>
      <div className="tools">
        {(
          [
            ['Circle', Circle],
            ['Arrow', MoveUpRight],
            ['Box', Square],
            ['Text', Type],
          ] as const
        ).map(([k, I]) => (
          <button key={k} aria-label={k} aria-pressed={k === kind} onClick={() => setKind(k)}>
            <I />
            {k}
          </button>
        ))}
        <button aria-label="Undo" disabled={!marks.length} onClick={() => setMarks(marks.slice(0, -1))}>
          <Undo2 />
        </button>
      </div>
      {kind === 'Text' && (
        <input
          aria-label="Annotation text"
          value={text}
          placeholder="Label text"
          onChange={(e) => setText(e.target.value)}
        />
      )}
      <div className={previous ? 'compare' : ''}>
        {previous && (
          <div>
            <small>Previous visit</small>
            <Picture file={previous.originalBlobId} />
          </div>
        )}
        <div>
          <small>Current visit</small>
          <canvas
            ref={ref}
            aria-label="Annotate photo"
            onPointerDown={(e) => {
              if (!img) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              start.current = pos(e);
            }}
            onPointerMove={(e) => draw(e)}
            onPointerUp={(e) => draw(e, true)}
            onPointerCancel={() => {
              start.current = undefined;
              if (img) paint(ref.current!, img, marks);
            }}
          />
        </div>
      </div>
      <button
        className="solid"
        disabled={!img}
        onClick={async () => {
          await db.unitPhotos.update(photo.id, { annotationsJson: JSON.stringify(marks) });
          close();
        }}
      >
        Save notes
      </button>
    </Modal>
  );
}

export function Signature({ job, client, close }: { job: Job; client: boolean; close: () => void }) {
  const [name, setName] = useState(client ? job.clientSignedName : job.technicianName);
  const [signed, setSigned] = useState(false);
  const ref = useRef<HTMLCanvasElement>(null);
  const active = useRef(false);
  const key = client ? 'clientSigBlobId' : 'techSigBlobId';
  return (
    <Modal title={client ? 'Client approval' : 'Technician signature'} close={close}>
      <label>
        Signed by
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <canvas
        className="pad"
        aria-label="Signature pad"
        ref={ref}
        width={760}
        height={290}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          active.current = true;
          const p = pos(e),
            g = e.currentTarget.getContext('2d')!;
          g.strokeStyle = '#143e38';
          g.lineWidth = 4;
          g.lineCap = 'round';
          g.beginPath();
          g.moveTo(p.x * 760, p.y * 290);
        }}
        onPointerMove={(e) => {
          if (active.current) {
            const p = pos(e),
              g = e.currentTarget.getContext('2d')!;
            g.lineTo(p.x * 760, p.y * 290);
            g.stroke();
            setSigned(true);
          }
        }}
        onPointerUp={() => (active.current = false)}
        onPointerCancel={() => (active.current = false)}
      />
      <div className="row">
        <button
          onClick={() => {
            ref.current!.getContext('2d')!.clearRect(0, 0, 760, 290);
            setSigned(false);
          }}
        >
          Clear
        </button>
        <button
          className="solid"
          disabled={!signed || !name.trim()}
          onClick={async () => {
            const b = await binary(await encode(ref.current!, 1, 'image/png'));
            await db.transaction('rw', db.jobs, db.blobs, async () => {
              if (job[key]) await db.blobs.delete(job[key]!);
              await db.blobs.add(b);
              await db.jobs.update(job.id, {
                [key]: b.id,
                [client ? 'clientSignedName' : 'technicianName']: name,
                updatedAt: Date.now(),
              });
            });
            close();
          }}
        >
          Save signature
        </button>
      </div>
    </Modal>
  );
}
