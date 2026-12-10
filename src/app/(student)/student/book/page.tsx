import type { Metadata } from 'next';
import Screen from '@/ui/pages/student/BookPage';

export const metadata: Metadata = { title: 'My book' };

/** /student/book — screen: src/ui/pages/student/BookPage.jsx. */
export default function Page() {
  return <Screen />;
}
