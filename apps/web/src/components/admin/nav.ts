import type { Permission } from '@masi/core';
import {
  Armchair,
  Bell,
  CalendarDays,
  ChartColumn,
  Clock,
  Eye,
  Flag,
  GraduationCap,
  House,
  LayoutDashboard,
  MapPin,
  MessageSquare,
  Navigation,
  Percent,
  ShieldCheck,
  SlidersVertical,
  Tag,
  TriangleAlert,
  UserCheck,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

export type NavKey =
  | 'dashboard'
  | 'placements'
  | 'bench'
  | 'bookings'
  | 'dispatch'
  | 'attendance'
  | 'customers'
  | 'workers'
  | 'payments'
  | 'services'
  | 'promotions'
  | 'crm'
  | 'complaints'
  | 'safety'
  | 'fraud'
  | 'training'
  | 'areas'
  | 'content'
  | 'reports'
  | 'staff'
  | 'settings';

export interface NavItem {
  key: NavKey;
  label: string;
  href: string;
  icon: LucideIcon;
  /** Shown only to staff holding this permission. */
  permission: Permission;
}

const item = (key: NavKey, label: string, icon: LucideIcon, permission: Permission): NavItem => ({
  key,
  label,
  href: key === 'dashboard' ? '/admin' : `/admin/${key}`,
  icon,
  permission,
});

/** The sidebar groups exactly as in `a-sidebar.dc.html`. */
export const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  { label: 'Overview', items: [item('dashboard', 'Dashboard', LayoutDashboard, 'dashboard.view')] },
  {
    label: 'Operations',
    items: [
      item('placements', 'Placements', UserCheck, 'placements.view'),
      item('bench', 'Bench (standby)', Armchair, 'bench.manage'),
      item('bookings', 'Bookings', CalendarDays, 'bookings.view'),
      item('dispatch', 'Dispatch', Navigation, 'dispatch.manage'),
      item('attendance', 'Attendance', Clock, 'attendance.manage'),
    ],
  },
  {
    label: 'People',
    items: [
      item('customers', 'Customers', House, 'customers.view'),
      item('workers', 'Workers & KYC', ShieldCheck, 'workers.view'),
    ],
  },
  {
    label: 'Money',
    items: [
      item('payments', 'Payments & payouts', Wallet, 'payments.view'),
      item('services', 'Services & pricing', Tag, 'pricing.manage'),
      item('promotions', 'Promotions & plans', Percent, 'promotions.manage'),
    ],
  },
  {
    label: 'Support & safety',
    items: [
      item('crm', 'Call center / CRM', MessageSquare, 'crm.use'),
      item('complaints', 'Complaints', Flag, 'complaints.view'),
      item('safety', 'Safety & SOS', TriangleAlert, 'safety.manage'),
      item('fraud', 'Fraud & bypass', Eye, 'fraud.manage'),
    ],
  },
  {
    label: 'Content',
    items: [
      item('training', 'Training', GraduationCap, 'training.manage'),
      item('areas', 'Areas & coverage', MapPin, 'areas.manage'),
      item('content', 'Content & alerts', Bell, 'content.manage'),
    ],
  },
  {
    label: 'Admin',
    items: [
      item('reports', 'Reports', ChartColumn, 'reports.view'),
      item('staff', 'Staff & roles', Users, 'staff.manage'),
      item('settings', 'Settings', SlidersVertical, 'settings.manage'),
    ],
  },
];
