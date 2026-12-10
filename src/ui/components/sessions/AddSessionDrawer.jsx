import { useEffect, useMemo, useState } from 'react';
import { api, useAction, useQuery } from '../../api';
import { fromDateTimeInput, fullName, gradeLabel, toDateInput } from '../../lib/format';
import { Button } from '../ui/Button';
import { Field, Input, Segmented, Select } from '../ui/Form';
import { Drawer } from '../ui/Overlay';
import { useResultToast } from '../ui/Toast';
import { firstPlace } from './SessionParts';

const OTHER = 'other'; // a place that isn't on her list, typed for this one session

/** Admin: book a session directly (phone / in-person bookings). Calls scheduling.createSessionAsAdmin. */
export function AddSessionDrawer({ open, onClose, defaultDate }) {
  const show = useResultToast();
  const { data: families = [] } = useQuery(() => api.families.listFamilies({ status: 'ACTIVE' }), []);
  const { data: locations = [] } = useQuery(() => api.scheduling.listLocations(), []);
  const students = useMemo(() => families.flatMap((f) => f.students.map((s) => ({ ...s, parentName: f.name, parentEmail: f.email }))), [families]);
  const [form, setForm] = useState({ studentId: '', mode: 'IN_PERSON', date: '', time: '16:00', durationMin: 45, locationId: '', address: '' });
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const [create, saving] = useAction(api.scheduling.createSessionAsAdmin);

  useEffect(() => {
    if (open) set({ date: toDateInput(defaultDate ? new Date(defaultDate) : new Date(Date.now() + 86400000)) });
  }, [open, defaultDate]);

  const student = students.find((s) => s.id === form.studentId);
  const placeId = form.locationId || firstPlace(locations) || OTHER;
  const location = locations.find((l) => l.id === placeId);
  const other = form.mode === 'IN_PERSON' && placeId === OTHER;
  const noAddress = form.mode === 'IN_PERSON' && (other || location?.kind === 'HOME') && !form.address.trim();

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
            disabled={saving || !form.studentId || noAddress}
            onClick={async () => {
              const startsAt = fromDateTimeInput(form.date, form.time).toISOString();
              const res = await create({ studentId: form.studentId, mode: form.mode, locationId: other ? null : placeId, address: form.address, startsAt, durationMin: form.durationMin });
              if (show(res, 'Session added', `${student.firstName}’s family has been notified.`)) onClose();
            }}
          >
            Add session
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <Field label="Student" hint={student && `We’ll tell ${student.parentName}${student.parentEmail ? ` at ${student.parentEmail}` : ''}, and it goes on their Sessions page.`}>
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
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date">{(id) => <Input id={id} type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} />}</Field>
          <Field label="Start time">{(id) => <Input id={id} type="time" step={900} value={form.time} onChange={(e) => set({ time: e.target.value })} />}</Field>
        </div>
        <Field label="Length">
          <Segmented label="Length" value={form.durationMin} onChange={(durationMin) => set({ durationMin })} className="w-full" options={[30, 45, 60].map((m) => ({ value: m, label: `${m} min` }))} />
        </Field>
        {form.mode === 'IN_PERSON' ? (
          <>
            <Field label="Location">
              {(id) => (
                <Select id={id} value={placeId} onChange={(e) => set({ locationId: e.target.value })}>
                  {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  <option value={OTHER}>Other location</option>
                </Select>
              )}
            </Field>
            {location?.kind === 'HOME' && <Field label="Home address">{(id) => <Input id={id} value={form.address} onChange={(e) => set({ address: e.target.value })} placeholder="Street address" />}</Field>}
            {other && <Field label="Where" hint="To keep a place on this list, add it in Settings, Locations.">{(id) => <Input id={id} value={form.address} maxLength={200} onChange={(e) => set({ address: e.target.value })} placeholder="Name or address" />}</Field>}
          </>
        ) : (
          <p className="rounded-md bg-muted px-3 py-2.5 text-body text-muted-foreground">Uses your video link from Settings. You can change it for this session afterwards.</p>
        )}
      </div>
    </Drawer>
  );
}
