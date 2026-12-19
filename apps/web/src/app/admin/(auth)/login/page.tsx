import type { Metadata } from 'next';
import { AuthShell } from '@/components/admin/auth-shell';
import { SignInForm } from './sign-in-form';

export const metadata: Metadata = { title: 'Sign in' };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; expired?: string; disabled?: string; reset?: string }>;
}) {
  const sp = await searchParams;
  const notice = sp.disabled
    ? {
        tone: 'danger' as const,
        text: 'Yeh account band kar diya gaya hai. Super admin se rabta karein.',
      }
    : sp.expired
      ? { tone: 'info' as const, text: 'Aap ka session khatam ho gaya — dobara sign in karein.' }
      : null;
  return (
    <AuthShell
      headline="Har ghar, har masi — ek jagah se"
      sub="Verification, placements, dispatch, payments aur safety ka poora control."
    >
      <SignInForm next={sp.next ?? ''} notice={notice} />
    </AuthShell>
  );
}
