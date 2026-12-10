import type { Metadata } from 'next';
import Screen from '@/ui/pages/student/HomePage';

export const metadata: Metadata = { title: 'Home' };

/** /student/home — screen: src/ui/pages/student/HomePage.jsx. */
export default function Page() {
  return <Screen />;
}
