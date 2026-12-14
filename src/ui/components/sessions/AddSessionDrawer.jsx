import { useEffect, useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';
import { api, useAction, useQuery } from '../../api';
import { cn } from '../../lib/cn';
import { fromDateTimeInput, fullName, gradeLabel, toDateInput } from '../../lib/format';
import { Button } from '../ui/Button';
import { CheckBox, Field, Input, Segmented, Select } from '../ui/Form';
import { Drawer } from '../ui/Overlay';
import { useResultToast } from '../ui/Toast';
import { LOCATION_ICON, firstPlace } from './SessionParts';

const OTHER = 'other'; // a place that isn't on her list

/** Admin: book a session directly (phone / in-person bookings). Calls scheduling.createSessionAsAdmin. */
export function AddSessionDrawer({ open, onClose, defaultDate }) {
  const show = useResultToast();
  const { data: families = [] } = useQuery(() => api.families.listFamilies({ status: 'ACTIVE' }), []);
  const { data: locations = [] } = useQuery(() => api.scheduling.listLocations(), []);
  const students = useMemo(() => families.flatMap((f) => f.students.map((s) => ({ ...s, parentName: f.name, parentEmail: f.email }))), [families]);
  const [form, setForm] = useState({ studentId: '', mode: 'IN_PERSON', date: '', time: '16:00', durationMin: 45, locationId: '', address: '', keep: true });
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const [create, saving] = useAction(api.scheduling.createSessionAsAdmin);
  const [addPlace, adding] = useAction(api.scheduling.addLocation);

  useEffect(() => {
    if (open) set({ locationId: '', address: '', keep: true, date: toDateInput(defaultDate ? new Date(defaultDate) : new Date(Date.now() + 86400000)) });
  }, [open, defaultDate]);

  const student = students.find((s) => s.id === form.studentId);
  // A place that has left the list since (removed, or just saved under its own id) falls back to the first.
  const placeId = form.locationId === OTHER || locations.some((l) => l.id === form.locationId) ? form.locationId : firstPlace(locations) || OTHER;
  const location = locations.find((l) => l.id === placeId);
  const other = form.mode === 'IN_PERSON' && placeId === OTHER;
  const noAddress = other && !form.address.trim();

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Add session"
      subtitle="For sessions booked by phone or in person. It’s confirmed straight away."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={saving || adding || !form.studentId || noAddress}
            onClick={async () => {
              const startsAt = fromDateTimeInput(form.date, form.time).toISOString();
              // Keeping a typed place saves it first, then books there. One she already has is used as it is.
              const name = form.address.trim();
              const had = other && locations.find((l) => l.name.toLowerCase() === name.toLowerCase());
              const kept = other && form.keep && !had ? await addPlace({ name, kind: 'LIBRARY' }) : null;
              if (kept && !kept.ok) return show(kept);
              const where = had?.id ?? kept?.data.id ?? (other ? null : placeId);
              if (kept) set({ locationId: where }); // so trying again after a clash doesn't add it twice
              const res = await create({ studentId: form.studentId, mode: form.mode, locationId: where, address: form.address, startsAt, durationMin: form.durationMin });
              if (show(res, 'Session added', `${student.firstName}’s family has been notified.`)) onClose();
            }}
          >
            Add session
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <Field label="Student" hint={student && `We’ll tell ${student.parentEmail || student.parentName}.`}>
          {(id) => (
            <Select id={id} value={form.studentId} onChange={(e) => set({ studentId: e.target.value })}>
              <option value="">Choose a student</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>{fullName(s)}, {gradeLabel(s.grade)}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="How">
          <Segmented label="How" value={form.mode} onChange={(mode) => set({ mode })} className="w-full" options={[{ value: 'IN_PERSON', label: 'In person' }, { value: 'VIDEO', label: 'Video call' }]} />
        </Field>
        {form.mode === 'IN_PERSON' ? (
          <>
            <Field label="Location">
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Location">
                {[...locations, { id: OTHER, name: 'Other location' }].map((l) => {
                  const sel = placeId === l.id;
                  const Icon = LOCATION_ICON[l.kind] ?? MapPin;
                  return (
                    <button
                      key={l.id}
                      type="button"
                      role="radio"
                      aria-checked={sel}
                      onClick={() => set({ locationId: l.id, address: '' })}
                      className={cn('flex min-h-12 items-center gap-2 rounded-md border px-3 py-2 text-left text-body font-medium leading-tight transition-colors', sel ? 'border-primary bg-brand-soft text-brand-soft-foreground ring-1 ring-primary' : 'border-border bg-card hover:bg-accent')}
                    >
                      <Icon size={16} className="shrink-0" aria-hidden />
                      <span className="min-w-0 break-words">{l.name}</span>
                    </button>
                  );
                })}
              </div>
            </Field>
            {location?.kind === 'HOME' && <Field label="Home address (optional)">{(id) => <Input id={id} value={form.address} maxLength={200} onChange={(e) => set({ address: e.target.value })} placeholder="Street address" />}</Field>}
            {other && (
              <div>
                <Field label="Where">{(id) => <Input id={id} autoFocus value={form.address} maxLength={80} onChange={(e) => set({ address: e.target.value })} placeholder="Name of the place" />}</Field>
                {/* CheckRow's 18px box (R6, P-ui D7): the native box is invisible, laid over the drawn one so a click
                    or a tap lands on it, and its focus ring shows on the box. */}
                <label className="mt-2 flex min-h-10 cursor-pointer items-center gap-2.5 text-body">
                  <span className="relative grid shrink-0">
                    <input type="checkbox" checked={form.keep} onChange={(e) => set({ keep: e.target.checked })} className="peer absolute inset-0 m-0 size-full cursor-pointer appearance-none opacity-0" />
                    <CheckBox checked={form.keep} />
                  </span>
                  Keep it on my list of locations
                </label>
              </div>
            )}
          </>
        ) : (
          <p className="rounded-md bg-muted px-3 py-2.5 text-body text-muted-foreground">Uses your video link from Settings. You can change it for this session afterwards.</p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date">{(id) => <Input id={id} type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} />}</Field>
          <Field label="Start time">{(id) => <Input id={id} type="time" step={900} value={form.time} onChange={(e) => set({ time: e.target.value })} />}</Field>
        </div>
        <Field label="Length">
          <Segmented label="Length" value={form.durationMin} onChange={(durationMin) => set({ durationMin })} className="w-full" options={[30, 45, 60].map((m) => ({ value: m, label: `${m} min` }))} />
        </Field>
      </div>
    </Drawer>
  );
}
