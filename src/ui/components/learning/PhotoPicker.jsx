'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Camera, FileText, Images, Loader2, X } from 'lucide-react';
import { api } from '../../api';
import { Button } from '../ui/Button';
import { cn } from '../../lib/cn';
import { shrinkPhoto } from '../../lib/shrinkPhoto';

const UNREADABLE = 'Use a JPG or PNG photo';
const isPdf = (file) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

let nextKey = 0;

/**
 * Pages photographed with the phone or chosen from its library, in order (S46; S47 reuses it for a hand-in).
 * Each photo shows at once from a local preview, is shrunk (shrinkPhoto) and uploaded on its own
 * (api.content.uploadFile); a failed one keeps its file for 'Try again' while the others carry on.
 *
 * @param {object} props
 * @param {string} [props.label]  the word for one item: 'Page' → 'Page 1', 'Remove page 1', '3 pages ready'
 * @param {number} [props.max]    the most items (both buttons are disabled at it)
 * @param {boolean} [props.files] also take PDFs ('Choose photos or files'), uploaded as they are
 * @param {boolean} [props.disabled]
 * @param {(ids: string[], state: { uploading: number, failed: number }) => void} props.onChange
 *        the finished file ids in order, and how many are still uploading or failed
 *        (the parent keeps its submit disabled while either is above 0)
 */
export function PhotoPicker({ label = 'Page', max = 10, files = false, disabled = false, onChange }) {
  const word = label.toLowerCase();
  const plural = `${word}s`;
  const [items, setItems] = useState([]);
  const [said, say] = useState('');
  const [dragging, setDragging] = useState(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const uploading = items.filter((i) => i.status === 'uploading').length;
  const failed = items.filter((i) => i.status === 'failed').length;
  const ready = items.filter((i) => i.status === 'ready');
  const full = items.length >= max;
  const off = disabled || full;

  useEffect(() => {
    onChangeRef.current?.(ready.map((i) => i.fileId), { uploading, failed });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  // Previews are freed when the picker goes away.
  useEffect(() => () => itemsRef.current.forEach((i) => i.preview && URL.revokeObjectURL(i.preview)), []);

  const update = (key, patch) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const numberOf = (key) => itemsRef.current.findIndex((i) => i.key === key) + 1;

  const send = async (item) => {
    update(item.key, { status: 'uploading', error: null });
    let file = item.file;
    if (!item.pdf) {
      const shrunk = await shrinkPhoto(file);
      // shrinkPhoto hands back the file untouched (no base64) when the browser couldn't decode it.
      if (!shrunk.base64 && typeof createImageBitmap === 'function') return fail(item.key, UNREADABLE);
      file = shrunk.file;
    }
    const r = await api.content.uploadFile({ file, filename: file.name, mimeType: file.type || (item.pdf ? 'application/pdf' : 'image/jpeg'), sizeBytes: file.size });
    if (!itemsRef.current.some((i) => i.key === item.key)) return; // removed while it went up
    if (!r.ok) return fail(item.key, r.error);
    const list = itemsRef.current.map((i) => (i.key === item.key ? { ...i, status: 'ready', fileId: r.data.id, error: null } : i));
    itemsRef.current = list;
    setItems(list);
    if (list.every((i) => i.status === 'ready')) say(`${list.length} ${list.length === 1 ? word : plural} ready`);
  };

  const fail = (key, error) => {
    if (!itemsRef.current.some((i) => i.key === key)) return;
    update(key, { status: 'failed', error });
    say(`${label} ${numberOf(key)} didn’t upload`);
  };

  const add = (picked) => {
    const room = max - itemsRef.current.length;
    const take = [...picked].filter((f) => f.type.startsWith('image/') || (files && isPdf(f))).slice(0, Math.max(0, room));
    if (!take.length) return;
    const added = take.map((file) => {
      const pdf = isPdf(file);
      return { key: ++nextKey, file, pdf, preview: pdf ? null : URL.createObjectURL(file), status: 'uploading', fileId: null, error: null };
    });
    const list = [...itemsRef.current, ...added];
    itemsRef.current = list;
    setItems(list);
    say(added.length === 1 ? `${label} ${list.length} added` : `${label}s ${list.length - added.length + 1}–${list.length} added`);
    added.forEach(send);
  };

  const remove = (key) => {
    const gone = itemsRef.current.find((i) => i.key === key);
    if (gone?.preview) URL.revokeObjectURL(gone.preview);
    const list = itemsRef.current.filter((i) => i.key !== key);
    itemsRef.current = list;
    setItems(list);
  };

  const move = (index, by) => {
    const list = [...itemsRef.current];
    [list[index], list[index + by]] = [list[index + by], list[index]];
    itemsRef.current = list;
    setItems(list);
  };

  const line = full
    ? `That’s the most ${plural} (${max})`
    : failed
      ? `Fix or remove the ${word} that didn’t upload`
      : uploading
        ? `Uploading ${items.length - uploading + 1} of ${items.length}… Wait for the ${plural} to finish`
        : items.length
          ? `${items.length} ${items.length === 1 ? word : plural} ready`
          : null;

  // Labels styled as the app's large Button, at least 56px tall; the file input inside takes the tap and the focus.
  // (px-3! and whitespace-normal!: half a phone's width still fits 'Choose photos or files'.)
  const pickerButton = cn('min-h-14 w-full px-3! text-center whitespace-normal! focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring', off ? 'pointer-events-none opacity-45' : 'cursor-pointer');

  return (
    <div
      className={cn('relative space-y-4 rounded-lg', dragging && 'outline-2 outline-offset-4 outline-dashed outline-primary')}
      onDragOver={(e) => {
        if (off || !e.dataTransfer?.types?.includes('Files')) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false);
      }}
      onDrop={(e) => {
        if (off) return;
        e.preventDefault();
        setDragging(false);
        add(e.dataTransfer.files);
      }}
    >
      <div className="grid grid-cols-2 gap-3 max-[359px]:grid-cols-1">
        {/* A phone or tablet opens the camera; a desktop (a fine pointer that hovers) has none, so it's hidden there. */}
        <Button as="label" variant="primary" size="lg" icon={Camera} aria-disabled={off || undefined} className={cn(pickerButton, '[@media(hover:hover)_and_(pointer:fine)]:hidden')}>
          Take a photo
          <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={off} onChange={(e) => { add(e.target.files ?? []); e.target.value = ''; }} />
        </Button>
        <Button as="label" variant="secondary" size="lg" icon={Images} aria-disabled={off || undefined} className={pickerButton}>
          {files ? 'Choose photos or files' : 'Choose photos'}
          <input type="file" accept={files ? 'image/*,application/pdf' : 'image/*'} multiple className="sr-only" disabled={off} onChange={(e) => { add(e.target.files ?? []); e.target.value = ''; }} />
        </Button>
      </div>

      {dragging && (
        <p className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-lg bg-card/85 text-title text-primary">Drop photos here</p>
      )}

      {line && (
        <p className={cn('text-small font-medium', failed ? 'text-critical' : 'text-muted-foreground')}>
          {uploading > 0 && !full && <Loader2 size={14} strokeWidth={1.75} className="mr-1.5 inline animate-spin align-[-2px]" aria-hidden />}
          {line}
        </p>
      )}

      {items.length > 0 && (
        <ol className="grid grid-cols-2 gap-3 min-[600px]:grid-cols-3 lg:grid-cols-4">
          {items.map((item, index) => {
            const n = index + 1;
            return (
              <li key={item.key} className="min-w-0">
                {/* A failed photo's message starts below Remove and is in the flow, so the tile grows when it has to
                    (overflow-clip: with overflow-hidden the tile keeps its 3:4 height and cuts the message off). */}
                <div className={cn('relative aspect-[3/4] overflow-clip rounded-lg bg-muted', item.status === 'failed' ? 'flex flex-col justify-end border-2 border-critical pt-11 pointer-coarse:pt-[44px]' : 'border border-border')}>
                  {item.pdf ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-3 text-center">
                      <FileText size={32} strokeWidth={1.75} className="text-muted-foreground" aria-hidden />
                      <span className="line-clamp-3 break-all text-small text-foreground">{item.file.name}</span>
                    </div>
                  ) : (
                    item.error !== UNREADABLE && (
                      // eslint-disable-next-line @next/next/no-img-element -- a local preview (blob: URL), not a page asset
                      <img src={item.preview} alt={`${label} ${n}`} className={cn('absolute inset-0 h-full w-full object-contain', item.status === 'uploading' && 'opacity-40')} />
                    )
                  )}
                  <span aria-hidden className="tabular absolute left-2 top-2 grid size-7 place-items-center rounded-md bg-primary text-small font-semibold text-primary-foreground">{n}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${word} ${n}`}
                    onClick={() => remove(item.key)}
                    className="absolute right-0 top-0 grid size-11 place-items-center rounded-md pointer-coarse:size-[44px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <span className="grid size-7 place-items-center rounded-md bg-card text-foreground shadow-sm ring-1 ring-border">
                      <X size={15} strokeWidth={2} aria-hidden />
                    </span>
                  </button>
                  {item.status === 'uploading' && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-small font-medium text-foreground">
                      <Loader2 size={22} strokeWidth={1.75} className="animate-spin" aria-hidden />
                      Uploading…
                    </div>
                  )}
                  {item.status === 'failed' && (
                    <div className="relative space-y-2 bg-card/95 p-2 text-center">
                      <p className="text-small font-medium text-critical">{item.error}</p>
                      {item.error !== UNREADABLE && (
                        <Button size="sm" className="w-full" onClick={() => send(item)}>Try again</Button>
                      )}
                    </div>
                  )}
                </div>
                {/* The arrows take their own row where they don't fit beside the label (a narrow phone, Large text). */}
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-1">
                  <span title={`${label} ${n}`} className="min-w-0 truncate text-small font-medium text-foreground">{label} {n}</span>
                  {items.length > 1 && (
                    <span className="ml-auto flex gap-1">
                      {index > 0 && (
                        <Button variant="ghost" size="xs" aria-label={`Move ${word} ${n} earlier`} className="min-h-10 min-w-10 pointer-coarse:min-w-[44px]" onClick={() => move(index, -1)}>
                          <ArrowLeft size={16} strokeWidth={1.75} aria-hidden />
                        </Button>
                      )}
                      {index < items.length - 1 && (
                        <Button variant="ghost" size="xs" aria-label={`Move ${word} ${n} later`} className="min-h-10 min-w-10 pointer-coarse:min-w-[44px]" onClick={() => move(index, 1)}>
                          <ArrowRight size={16} strokeWidth={1.75} aria-hidden />
                        </Button>
                      )}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <p role="status" className="sr-only">{said}</p>
    </div>
  );
}
