import type { ReactNode } from 'react';
import { Sidebar } from '@/components/admin/sidebar';
import { ErrorPanel } from '@/components/admin/states';
import { getStaffMe } from '@/lib/admin/me';
import { signOut } from '../(auth)/actions';

export default async function ShellLayout({ children }: { children: ReactNode }) {
  const me = await getStaffMe();
  if ('error' in me) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background p-8">
        <div className="w-full max-w-lg">
          <ErrorPanel message={`Admin load nahi ho saka: ${me.error}`} />
        </div>
      </main>
    );
  }
  return (
    <div className="flex min-h-screen flex-wrap bg-background">
      <Sidebar
        user={{ id: me.id, name: me.fullName, roleLabel: me.roleLabel }}
        permissions={[...me.permissions]}
        logoutAction={signOut}
      />
      <main className="flex min-w-0 flex-[999_1_560px] flex-col">{children}</main>
    </div>
  );
}
