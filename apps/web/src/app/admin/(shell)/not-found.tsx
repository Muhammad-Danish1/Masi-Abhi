import { SearchX } from 'lucide-react';
import Link from 'next/link';
import { AdminPage } from '@/components/admin/page';
import { EmptyState } from '@/components/admin/states';
import { Button } from '@/components/ui/button';

export default function AdminNotFound() {
  return (
    <AdminPage crumb="Admin" title="Page nahi mila">
      <EmptyState
        icon={SearchX}
        title="Yeh page maujood nahi"
        body="Link purana ho sakta hai. Sidebar se sahi section kholein."
        action={
          <Button variant="outline" asChild>
            <Link href="/admin">Dashboard</Link>
          </Button>
        }
      />
    </AdminPage>
  );
}
