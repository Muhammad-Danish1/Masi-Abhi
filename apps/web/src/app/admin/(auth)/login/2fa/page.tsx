import type { Metadata } from 'next';
import { AuthShell } from '@/components/admin/auth-shell';
import { TwoStepForm } from './two-step-form';

export const metadata: Metadata = { title: '2-step verification' };

export default async function TwoStepPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return (
    <AuthShell
      headline="CNIC aur ghar ki maloomat yahan mehfooz hai"
      sub="Is liye har login pe 2-step verification lazmi hai."
    >
      <TwoStepForm next={next ?? ''} />
    </AuthShell>
  );
}
