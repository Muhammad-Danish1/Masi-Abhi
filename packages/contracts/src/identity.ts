import {
  ADDRESS_LABELS,
  CNIC_STATUSES,
  CONTACT_RELATIONS,
  HOME_TYPES,
  PLATFORMS,
  POLICY_KINDS,
  STAFF_ROLES,
  UPLOAD_PURPOSES,
  USER_STATUSES,
  VERIFICATION_STATUSES,
} from '@masi/core';
import { z } from 'zod';
import * as s from './common';
import { endpoint } from './endpoint';

// ─── App config ──────────────────────────────────────────────────────────────

export const appConfig = z.object({
  minVersion: z.string(),
  maintenance: z.boolean(),
  helplines: z.object({ customer: z.string(), worker: z.string(), safety: z.string() }),
  supportHours: z.string(),
  /** Fair salary inputs, so c-services/c-service-detail can show monthly salaries. */
  pricing: z.object({ fairRatePerHourPaisa: s.paisa, salaryRoundingPaisa: s.paisa }),
  cities: z.array(z.object({ code: z.string(), name: z.string(), live: z.boolean() })),
  areas: z.array(
    z.object({
      id: s.id,
      name: z.string(),
      status: z.enum(['live', 'coming_soon', 'paused']),
      instantEnabled: z.boolean(),
      /** Centre of the area, for placing the map pin when picked from search. */
      center: z.object({ lat: z.number(), lng: z.number() }).nullable(),
    }),
  ),
});

export const getAppConfig = endpoint({
  method: 'GET',
  path: '/v1/app/config',
  audience: 'public',
  output: appConfig,
  summary:
    'Minimum app version, maintenance flag, helplines and served areas (c-splash, c-offline).',
});

// ─── Me ──────────────────────────────────────────────────────────────────────

export const userPrefs = z.object({
  push: z.boolean().optional(),
  whatsappUpdates: z.boolean().optional(),
  promos: z.boolean().optional(),
  locationMatchOnCheckIn: z.boolean().optional(),
  voiceHelp: z.boolean().optional(),
  voiceSpeed: z.enum(['slow', 'normal', 'fast']).optional(),
  jobAlarm: z.boolean().optional(),
  whatsappJobAlerts: z.boolean().optional(),
  autoOfflineAt21: z.boolean().optional(),
});
export type UserPrefs = z.infer<typeof userPrefs>;

/** Where a signed-in customer resumes signup: profile → location/address → done. */
export const customerStep = z.enum(['profile', 'address', 'done']);

export const customerSummary = z.object({
  customerNumber: z.string(),
  fullName: z.string(),
  email: z.string().nullable(),
  city: z.string(),
  photoUrl: z.url().nullable(),
  cnicStatus: z.enum(CNIC_STATUSES),
  cnicMasked: z.string().nullable(),
  referralCode: z.string(),
});

export const staffSummary = z.object({
  fullName: z.string(),
  staffRole: z.enum(STAFF_ROLES),
  permissions: z.array(z.string()),
  areaIds: z.array(s.id),
});

export const workerSummary = z.object({
  workerNumber: z.string(),
  fullName: z.string(),
  photoUrl: z.url().nullable(),
  level: z.union([z.literal(0), s.workerLevel]),
  verificationStatus: z.enum(VERIFICATION_STATUSES),
  online: z.boolean(),
});

export const me = z.object({
  id: s.id,
  role: z.enum(['customer', 'worker', 'staff']).nullable(),
  status: z.enum(USER_STATUSES),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  language: s.language,
  prefs: userPrefs,
  unreadNotifications: z.int(),
  customer: customerSummary.nullable(),
  customerStep: customerStep.nullable(),
  /** Null until the worker saves registration step 1. */
  worker: workerSummary.nullable(),
  staff: staffSummary.nullable(),
  /** Policy versions to accept before going on (the app blocks until then). */
  pendingPolicies: z.array(z.object({ id: s.id, kind: z.enum(POLICY_KINDS), version: z.int() })),
});
export type Me = z.infer<typeof me>;

export const getMe = endpoint({
  method: 'GET',
  path: '/v1/me',
  audience: 'authenticated',
  output: me,
  summary: 'The signed-in user, their role profile and where onboarding resumes.',
});

export const chooseRole = endpoint({
  method: 'POST',
  path: '/v1/me/role',
  audience: 'authenticated',
  input: z.object({ role: z.enum(['customer', 'worker']) }),
  output: me,
  summary: 'One phone, one role: picks customer or worker once (s-role).',
});

export const updateSettings = endpoint({
  method: 'PATCH',
  path: '/v1/me/settings',
  audience: 'authenticated',
  input: z.object({ language: s.language.optional(), prefs: userPrefs.optional() }),
  output: me,
  summary: 'Language and notification/voice preferences (c-language, c-settings, w-settings).',
});

export const device = z.object({
  id: s.id,
  platform: z.enum(PLATFORMS),
  appVersion: z.string().nullable(),
  lastSeenAt: s.timestamp,
});

export const registerDevice = endpoint({
  method: 'POST',
  path: '/v1/me/devices',
  audience: 'authenticated',
  input: z.object({
    platform: z.enum(PLATFORMS),
    pushToken: z.string().min(10).max(4096).optional(),
    appVersion: z.string().max(32).optional(),
    fingerprint: z.string().max(128).optional(),
  }),
  output: device,
  summary: 'Registers this phone for push notifications (re-registering moves the token).',
});

export const removeDevice = endpoint({
  method: 'DELETE',
  path: '/v1/me/devices/:deviceId',
  audience: 'authenticated',
  params: z.object({ deviceId: s.id }),
  output: s.ok,
  summary: 'Forgets a device on logout.',
});

// ─── Account deletion ────────────────────────────────────────────────────────

export const DELETION_BLOCKERS = [
  'wallet_balance',
  'salary_due',
  'active_placement',
  'open_booking',
  'open_job',
  'worker_dues',
  'worker_advance',
] as const;

export const deletionBlocker = z.object({
  kind: z.enum(DELETION_BLOCKERS),
  /** Money to settle first, when the blocker is an amount. */
  amountPaisa: z.int().nullable(),
  /** Who it concerns (e.g. the masi whose salary is due). */
  name: z.string().nullable(),
});

export const getDeletionCheck = endpoint({
  method: 'GET',
  path: '/v1/me/deletion',
  audience: 'authenticated',
  output: z.object({ canDelete: z.boolean(), blockers: z.array(deletionBlocker) }),
  summary: 'What must be settled before the account can be deleted (c-modal-delete).',
});

export const deleteAccount = endpoint({
  method: 'DELETE',
  path: '/v1/me',
  audience: 'authenticated',
  input: z.object({ confirm: z.literal('DELETE') }),
  output: s.ok,
  summary: 'Deletes the account for good once nothing is owed either way (c-modal-delete).',
});

// ─── Emergency contacts ──────────────────────────────────────────────────────

export const emergencyContact = z.object({
  id: s.id,
  name: z.string(),
  relation: z.enum(CONTACT_RELATIONS),
  phone: z.string(),
  isPrimary: z.boolean(),
  notifyOnSos: z.boolean(),
  notifyOnArrival: z.boolean(),
});

const emergencyContactInput = z.object({
  name: z.string().trim().min(2).max(80),
  relation: z.enum(CONTACT_RELATIONS),
  phone: s.phone,
  isPrimary: z.boolean().optional(),
  notifyOnSos: z.boolean().optional(),
  notifyOnArrival: z.boolean().optional(),
});

export const listEmergencyContacts = endpoint({
  method: 'GET',
  path: '/v1/me/emergency-contacts',
  audience: 'authenticated',
  output: s.list(emergencyContact),
  summary: 'Emergency contacts told about SOS alerts (c-safety).',
});

export const addEmergencyContact = endpoint({
  method: 'POST',
  path: '/v1/me/emergency-contacts',
  audience: 'authenticated',
  input: emergencyContactInput,
  output: emergencyContact,
  summary: 'Adds an emergency contact (max 3; the first becomes primary).',
});

export const updateEmergencyContact = endpoint({
  method: 'PATCH',
  path: '/v1/me/emergency-contacts/:contactId',
  audience: 'authenticated',
  params: z.object({ contactId: s.id }),
  input: s.patchOf(emergencyContactInput),
  output: emergencyContact,
  summary: 'Edits an emergency contact.',
});

export const removeEmergencyContact = endpoint({
  method: 'DELETE',
  path: '/v1/me/emergency-contacts/:contactId',
  audience: 'authenticated',
  params: z.object({ contactId: s.id }),
  output: s.ok,
  summary: 'Removes an emergency contact.',
});

// ─── Uploads & waitlist ──────────────────────────────────────────────────────

export const createUpload = endpoint({
  method: 'POST',
  path: '/v1/uploads',
  audience: 'authenticated',
  input: z.object({
    purpose: z.enum(UPLOAD_PURPOSES),
    contentType: z.string().max(100),
    sizeBytes: z.int().min(1),
  }),
  output: s.uploadTicket,
  summary: 'Signed URL for one direct upload; send the returned path in the next call.',
});

export const joinWaitlist = endpoint({
  method: 'POST',
  path: '/v1/waitlist',
  audience: 'public',
  input: z.object({
    phone: s.phone.optional(),
    city: z.string().trim().min(2).max(60),
    areaText: z.string().trim().max(120).optional(),
  }),
  output: s.ok,
  summary: 'Notify me when Masi Abhi reaches my city.',
});

// ─── Customer profile & addresses ────────────────────────────────────────────

export const saveCustomerProfile = endpoint({
  method: 'PUT',
  path: '/v1/customer/profile',
  audience: 'customer',
  input: z.object({
    fullName: z.string().trim().min(2).max(80),
    email: z.email().optional(),
    photoPath: z.string().optional(),
    referralCode: z.string().trim().toUpperCase().max(20).optional(),
  }),
  output: me,
  summary: 'Signup step 1 and later profile edits (c-profile-setup, c-profile).',
});

export const household = z.object({
  homeType: z.enum(HOME_TYPES).nullable(),
  rooms: z.int().min(0).max(30).nullable(),
  washrooms: z.int().min(0).max(30).nullable(),
  familyMembers: z.int().min(1).max(40).nullable(),
  children: z.int().min(0).max(20).nullable(),
  elderly: z.int().min(0).max(20).nullable(),
  pets: z.boolean().nullable(),
  instructions: z.string().max(500).nullable(),
});

export const address = z.object({
  id: s.id,
  label: z.enum(ADDRESS_LABELS),
  name: z.string().nullable(),
  line1: z.string(),
  areaText: z.string(),
  landmark: z.string().nullable(),
  lat: z.number(),
  lng: z.number(),
  isDefault: z.boolean(),
  area: z
    .object({ id: s.id, name: z.string(), status: z.enum(['live', 'coming_soon', 'paused']) })
    .nullable(),
  /** Inside a live area — monthly and one-time requests are possible. */
  served: z.boolean(),
  household,
});
export type Address = z.infer<typeof address>;

const addressInput = z.object({
  label: z.enum(ADDRESS_LABELS).default('home'),
  name: z.string().trim().max(40).optional(),
  line1: z.string().trim().min(2).max(200),
  areaText: z.string().trim().min(2).max(120),
  landmark: z.string().trim().max(120).optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  isDefault: z.boolean().optional(),
  household: household.partial().optional(),
});

export const listAddresses = endpoint({
  method: 'GET',
  path: '/v1/customer/addresses',
  audience: 'customer',
  output: s.list(address),
  summary: 'Saved addresses, default first (c-addresses).',
});

export const addAddress = endpoint({
  method: 'POST',
  path: '/v1/customer/addresses',
  audience: 'customer',
  input: addressInput,
  output: address,
  summary: 'Saves an address; the first one becomes default (c-address).',
});

export const updateAddress = endpoint({
  method: 'PATCH',
  path: '/v1/customer/addresses/:addressId',
  audience: 'customer',
  params: z.object({ addressId: s.id }),
  input: s.patchOf(addressInput),
  output: address,
  summary: 'Edits an address or its household details (c-sheet-address, c-household).',
});

export const removeAddress = endpoint({
  method: 'DELETE',
  path: '/v1/customer/addresses/:addressId',
  audience: 'customer',
  params: z.object({ addressId: s.id }),
  output: s.ok,
  summary: 'Removes an address (kept for history; a new default is chosen).',
});

export const setDefaultAddress = endpoint({
  method: 'POST',
  path: '/v1/customer/addresses/:addressId/default',
  audience: 'customer',
  params: z.object({ addressId: s.id }),
  output: address,
  summary: 'Makes an address the default.',
});
