import type { Metadata } from 'next';
import Screen from '@/ui/pages/parent/LearningPage';

export const metadata: Metadata = { title: 'Homework' };

/** /student/learning — screen: src/ui/pages/parent/LearningPage.jsx. */
export default function Page() {
  return <Screen />;
}
