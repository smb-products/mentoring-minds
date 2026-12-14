import type { Metadata } from 'next';
import Screen from '@/ui/pages/student/StarsPage';

export const metadata: Metadata = { title: 'My stars' };

/** /student/stars — screen: src/ui/pages/student/StarsPage.jsx. */
export default function Page() {
  return <Screen />;
}
