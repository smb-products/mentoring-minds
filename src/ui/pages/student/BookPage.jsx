'use client';

import { useState } from 'react';
import { BookOpen, RotateCcw } from 'lucide-react';
import { api, useQuery } from '../../api';
import { useShell } from '../../components/shell/ShellContext';
import { AreaTag, Empty, PageHeader, PageLoading, Row, Section } from '../../components/ui/Display';
import { KIND_META } from '../admin/ContentPage';
import { ResourceViewer } from '../parent/LearningPage';

/** /student/book — data: books.bookForGrade, books.listRedo, content.listResourcesForStudent */
export default function StudentBookPage() {
  const { activeStudent: kid } = useShell();
  const { data: book } = useQuery(() => (kid ? api.books.bookForGrade({ grade: kid.grade }) : null), [kid?.grade]);
  const { data: redo = [] } = useQuery(() => (kid ? api.books.listRedo({ studentId: kid.id }) : []), [kid?.id]);
  const { data: library = [] } = useQuery(() => (kid ? api.content.listResourcesForStudent({ studentId: kid.id }) : []), [kid?.id]);
  const [viewing, setViewing] = useState(null);
  if (!kid) return <PageLoading />;

  return (
    <>
      <PageHeader title="My book" subtitle={book ? `${book.title}, Grade ${book.grade}.` : 'Worksheets, videos and notes from Mrs. Elliott.'} />
      <div className="space-y-6">
        {book && (
          <Section title="Questions to try again" description="Find each one in your book and give it another go.">
            {redo.length === 0 ? (
              <Empty icon={RotateCcw} title="Nothing to redo">Nice work!</Empty>
            ) : (
              <ul className="grid grid-cols-1 gap-3 p-4 @xl/page:grid-cols-2 @4xl/page:grid-cols-3 @3xl/page:p-5">
                {redo.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 rounded-md bg-muted/70 p-3">
                    <span className="tabular grid size-12 shrink-0 place-items-center rounded-md bg-brand-soft text-heading text-brand-soft-foreground">#{r.item.number}</span>
                    <span className="min-w-0">
                      <span className="block text-body font-medium">{r.testName}</span>
                      <AreaTag area={r.item.area} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        )}
        <Section title="From Mrs. Elliott">
          {library.length === 0 ? (
            <Empty icon={BookOpen} title="Nothing here yet">Worksheets and videos will show up here.</Empty>
          ) : (
            library.map((r) => {
              const Kind = KIND_META[r.kind];
              return (
                <Row key={r.id} onClick={() => setViewing(r)}>
                  <span className="grid size-9 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"><Kind.icon size={18} strokeWidth={1.75} aria-hidden /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body font-medium">{r.title}</p>
                    <p className="truncate text-small text-muted-foreground">{r.description}</p>
                  </div>
                </Row>
              );
            })
          )}
        </Section>
      </div>
      <ResourceViewer resource={viewing} onClose={() => setViewing(null)} />
    </>
  );
}
