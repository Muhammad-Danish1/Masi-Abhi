import { Lock } from 'lucide-react';
import { EmptyState } from './states';

/** Shown in place of a page the staff role may not open (direct link or old bookmark). */
export function NoAccess({ what }: { what: string }) {
  return (
    <div className="flex flex-1 items-center justify-center p-8">
      <EmptyState
        icon={Lock}
        title="Is page ki ijazat nahi"
        body={`${what} sirf un roles ke liye hai jinhein yeh permission mili ho. Zaroorat ho to Super admin se rabta karein.`}
      />
    </div>
  );
}
