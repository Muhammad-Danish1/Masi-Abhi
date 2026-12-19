import type { identity } from '@masi/contracts';
import { errorKind } from './errors';

export interface GateInput {
  languageChosen: boolean;
  introSeen: boolean;
  status: 'loading' | 'signedOut' | 'signedIn';
  me: identity.Me | undefined;
  /** The `getMe` failure, if any (blocked/deleted accounts land on /blocked). */
  meError: unknown;
}

export type GateRoute =
  | '/language'
  | '/intro'
  | '/login'
  | '/role'
  | '/blocked'
  | '/legal/accept'
  | '/customer/setup/profile'
  | '/customer/setup/location'
  | '/customer'
  | '/worker/onboard'
  | '/worker';

/**
 * Where the app should be for this user, in the order the design walks it:
 * c-language → c-onboard → c-login/c-otp → s-role → policies → signup steps → home.
 * `null` = still loading (keep the splash up).
 */
export function routeFor(input: GateInput): GateRoute | null {
  if (!input.languageChosen) return '/language';
  if (input.status === 'loading') return null;
  if (input.status === 'signedOut') return input.introSeen ? '/login' : '/intro';

  if (input.meError && errorKind(input.meError) === 'blocked') return '/blocked';
  const me = input.me;
  if (!me) return null;
  if (me.status === 'blocked' || me.status === 'suspended' || me.status === 'deleted') {
    return '/blocked';
  }
  if (!me.role) return '/role';
  if (me.pendingPolicies.length > 0) return '/legal/accept';

  if (me.role === 'customer') {
    if (me.customerStep === 'profile' || !me.customer) return '/customer/setup/profile';
    if (me.customerStep === 'address') return '/customer/setup/location';
    return '/customer';
  }
  if (me.role === 'worker') {
    const status = me.worker?.verificationStatus;
    if (!me.worker || status === 'draft') return '/worker/onboard';
    return '/worker';
  }
  // Staff use the admin dashboard, not the app.
  return '/blocked';
}

const PUBLIC_WHILE_SIGNED_OUT = ['/language', '/intro', '/login', '/otp', '/legal'];

function under(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * Whether `pathname` is a fine place to be while the gate says `target`.
 * Deep links and back navigation that leave the allowed area are sent to
 * `target` instead.
 */
export function allowedAt(target: GateRoute, pathname: string): boolean {
  if (under(pathname, '/dev')) return true;
  switch (target) {
    case '/language':
      return pathname === '/language';
    case '/intro':
      return pathname === '/intro' || pathname === '/language';
    case '/login':
      return (
        PUBLIC_WHILE_SIGNED_OUT.some((p) => under(pathname, p)) && pathname !== '/legal/accept'
      );
    case '/role':
      return pathname === '/role';
    case '/blocked':
      return pathname === '/blocked';
    case '/legal/accept':
      return under(pathname, '/legal');
    case '/customer/setup/profile':
      return pathname === '/customer/setup/profile' || pathname === '/legal';
    case '/customer/setup/location':
      return under(pathname, '/customer/setup') || pathname === '/legal';
    case '/customer':
      return (
        (under(pathname, '/customer') && !under(pathname, '/customer/setup')) ||
        pathname === '/legal'
      );
    case '/worker/onboard':
      return under(pathname, '/worker/onboard') || pathname === '/legal';
    case '/worker':
      return (
        (under(pathname, '/worker') && !under(pathname, '/worker/onboard')) || pathname === '/legal'
      );
  }
}
