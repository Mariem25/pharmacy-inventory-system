// Temporary page used while the real pages are being built (phase 4).
import { PageHeader } from '../components/ui';
import { EmptyState } from '../components/States';

export default function ComingSoon({ title }) {
  return (
    <>
      <PageHeader title={title} />
      <EmptyState message="This page is built in the next phase." />
    </>
  );
}
