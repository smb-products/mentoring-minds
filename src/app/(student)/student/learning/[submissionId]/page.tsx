import type { Metadata } from 'next';
import AssignmentItemPage from '@/ui/pages/parent/AssignmentItemPage';

export const metadata: Metadata = { title: 'Homework' };

/** /student/learning/[submissionId] — screen: src/ui/pages/parent/AssignmentItemPage.jsx. */
export default async function Page(props: PageProps<'/student/learning/[submissionId]'>) {
  return <AssignmentItemPage params={await props.params} />;
}
