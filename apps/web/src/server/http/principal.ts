import type { Language, StaffRole, UserRole } from '@masi/core';
import type { AppContext } from '../context';

/** The signed-in caller, resolved from the Supabase access token on every request. */
export interface Principal {
  userId: string;
  /** `null` until the user picks "Mujhe masi chahiye" / "Mujhe kaam chahiye". */
  role: UserRole | null;
  phone: string | null;
  email: string | null;
  language: Language;
  /** Staff only. */
  staffRole: StaffRole | null;
  /** Staff only: effective permissions for the staff role. */
  permissions: ReadonlySet<string>;
  /** Supabase authenticator assurance level (`aal2` = passed MFA). */
  aal: 'aal1' | 'aal2';
}

export interface Authenticator {
  /** Verifies a bearer token and loads the user. Throws `AppError` (401/403) when not allowed. */
  authenticate(token: string, ctx: AppContext): Promise<Principal>;
}
