'use client';

import { Star } from 'lucide-react';
import { api, useQuery } from '../../api';
import { useShell } from '../../components/shell/ShellContext';
import { Empty, PageHeader, PageLoading, Row, Section, Stars } from '../../components/ui/Display';
import { fmtDate } from '../../lib/format';
import { useRouter } from '../../lib/router';

/** /student/stars — data: assignments.listForStudent */
export default function StudentStarsPage() {
  const { activeStudent: kid } = useShell();
  const { navigate } = useRouter();
  const { data: work } = useQuery(() => (kid ? api.assignments.listForStudent({ studentId: kid.id }) : null), [kid?.id]);
  if (!kid || !work) return <PageLoading />;
  const done = work.filter((w) => w.status === 'GRADED').sort((a, b) => (b.submittedAt ?? '').localeCompare(a.submittedAt ?? ''));
  const total = done.reduce((n, w) => n + (w.stars ?? 0), 0);

  return (
    <>
      <PageHeader title="My stars" subtitle="You earn up to 3 for every homework." />
      <section aria-label="Stars so far" className="mb-6 flex flex-col items-center rounded-lg border border-border bg-card px-5 py-8 text-center shadow-card">
        <Star size={96} strokeWidth={1.5} className="fill-[#ffcf3f] text-[#b26b00]" aria-hidden />
        <p className="tabular mt-2 font-serif text-[4rem] font-bold leading-none">{total}</p>
        <p className="mt-1 text-body text-muted-foreground">{total === 1 ? 'star so far' : 'stars so far'}</p>
      </section>
      <Section title="Where they came from">
        {done.length === 0 ? (
          <Empty icon={Star} title="No stars yet">Finish a homework to earn your first ones.</Empty>
        ) : (
          done.map((w) => (
            <Row key={w.id} onClick={() => navigate(`/student/learning/${w.id}`)}>
              <div className="min-w-0 flex-1">
                <p className="truncate text-body font-medium">{w.assignment.title}</p>
                <p className="text-small text-muted-foreground">Finished {fmtDate(w.submittedAt)}</p>
              </div>
              <Stars count={w.stars} size={22} />
            </Row>
          ))
        )}
      </Section>
    </>
  );
}
