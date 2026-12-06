import type { Permission, StaffRole } from '@masi/core';

/** Each permission in plain words, grouped as the role editor shows them. */
export const PERMISSION_GROUPS: { label: string; items: { key: Permission; label: string }[] }[] = [
  {
    label: 'People',
    items: [
      { key: 'dashboard.view', label: 'Dashboard dekhna' },
      { key: 'customers.view', label: 'Customers · dekhna' },
      { key: 'customers.manage', label: 'Customers · badalna / block' },
      { key: 'workers.view', label: 'Workers · dekhna' },
      { key: 'workers.verify', label: 'Workers verify karna' },
      { key: 'workers.manage', label: 'Workers · badalna / suspend' },
      { key: 'documents.view', label: 'CNIC / documents dekhna' },
      { key: 'phone.reveal', label: 'Asal phone number dekhna' },
    ],
  },
  {
    label: 'Operations',
    items: [
      { key: 'placements.view', label: 'Placements · dekhna' },
      { key: 'placements.manage', label: 'Placements · banana / badalna' },
      { key: 'bookings.view', label: 'Bookings · dekhna' },
      { key: 'bookings.manage', label: 'Bookings · banana / badalna' },
      { key: 'dispatch.manage', label: 'Dispatch chalana' },
      { key: 'attendance.manage', label: 'Attendance theek karna' },
      { key: 'bench.manage', label: 'Bench (standby) chalana' },
    ],
  },
  {
    label: 'Money',
    items: [
      { key: 'payments.view', label: 'Payments dekhna' },
      { key: 'payouts.approve', label: 'Payouts approve' },
      { key: 'refunds.approve', label: 'Refund approve' },
      { key: 'wallet.adjust', label: 'Wallet adjust (chhota)' },
      { key: 'wallet.adjust_large', label: 'Wallet adjust (bara)' },
      { key: 'advances.approve', label: 'Advance approve' },
      { key: 'pricing.manage', label: 'Pricing badalna' },
      { key: 'promotions.manage', label: 'Promotions / plans' },
    ],
  },
  {
    label: 'Support & safety',
    items: [
      { key: 'crm.use', label: 'Call center / CRM' },
      { key: 'complaints.view', label: 'Complaints · dekhna' },
      { key: 'complaints.respond', label: 'Complaints · jawab dena' },
      { key: 'safety.manage', label: 'SOS / safety chalana' },
      { key: 'blocks.manage', label: 'Block / blacklist' },
      { key: 'fraud.manage', label: 'Fraud & bypass' },
    ],
  },
  {
    label: 'Admin',
    items: [
      { key: 'training.manage', label: 'Training' },
      { key: 'content.manage', label: 'Content / notifications' },
      { key: 'areas.manage', label: 'Areas & coverage' },
      { key: 'reports.view', label: 'Reports' },
      { key: 'staff.manage', label: 'Staff & roles' },
      { key: 'settings.manage', label: 'Settings' },
      { key: 'audit.view', label: 'Audit log' },
    ],
  },
];

/** Shown under each role in the invite dialog. */
export const ROLE_BLURBS: Record<StaffRole, string> = {
  super_admin: 'Sab kuch · staff, settings aur pricing bhi',
  operations_manager: 'Placements, bookings, dispatch, complaints',
  hiring_manager: 'Hiring requests, placements, bench',
  verification: 'Documents, NADRA, references',
  support_agent: 'CRM, bookings, complaints',
  safety: 'SOS, incidents, blacklist · asal numbers dekh sakte hain',
  finance: 'Payouts, refunds, pricing',
};

export const ROLE_TONES: Record<StaffRole, 'p' | 'i' | 'a' | 's' | 'd' | 'dark'> = {
  super_admin: 'dark',
  operations_manager: 'p',
  hiring_manager: 'p',
  verification: 'i',
  support_agent: 'a',
  safety: 'd',
  finance: 's',
};
