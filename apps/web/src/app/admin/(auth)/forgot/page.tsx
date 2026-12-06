import type { Metadata } from 'next';
import { AuthShell } from '@/components/admin/auth-shell';
import { ForgotForm } from './forgot-form';

export const metadata: Metadata = { title: 'Password reset' };

export default function ForgotPage() {
  return (
    <AuthShell
      headline="Password bhool gaye?"
      sub="Reset link sirf aap ki work email pe jata hai aur 15 minute chalta hai."
    >
      <ForgotForm />
    </AuthShell>
  );
}
