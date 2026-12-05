import {
  ADDRESS_LABELS,
  CNIC_STATUSES,
  CONTACT_RELATIONS,
  HOME_TYPES,
  LANGUAGES,
  PLATFORMS,
  STAFF_ROLES,
  STAFF_STATUSES,
  USER_ROLES,
  USER_STATUSES,
} from '@masi/core';
import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  primaryKey,
  smallint,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import {
  createdAt,
  enumText,
  geographyPoint,
  id,
  instant,
  latitude,
  longitude,
  oneOf,
  pointFrom,
  ref,
  timestamps,
} from './_columns';
import { table } from './_table';
import { areas } from './catalog';

/** Mirrors Supabase `auth.users` (same id). Role and status are authoritative here. */
export const users = table(
  'users',
  {
    id: ref().primaryKey(),
    role: enumText(USER_ROLES),
    status: enumText(USER_STATUSES).notNull().default('active'),
    phone: text(),
    email: text(),
    language: enumText(LANGUAGES).notNull().default('ur-Latn'),
    suspendedUntil: instant(),
    lastSeenAt: instant(),
    deletedAt: instant(),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('users_phone_key').on(t.phone),
    uniqueIndex('users_email_key').on(t.email),
    oneOf('users', t.role, USER_ROLES),
    oneOf('users', t.status, USER_STATUSES),
    oneOf('users', t.language, LANGUAGES),
  ],
);

export interface UserPrefs {
  push?: boolean;
  whatsappUpdates?: boolean;
  promos?: boolean;
  locationMatchOnCheckIn?: boolean;
  voiceHelp?: boolean;
  voiceSpeed?: 'slow' | 'normal' | 'fast';
  jobAlarm?: boolean;
  whatsappJobAlerts?: boolean;
  autoOfflineAt21?: boolean;
}

export const userSettings = table('user_settings', {
  userId: ref()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  prefs: jsonb().$type<UserPrefs>().notNull().default({}),
  updatedAt: instant().notNull().defaultNow(),
});

export const customerProfiles = table(
  'customer_profiles',
  {
    userId: ref()
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    customerNumber: text().notNull(),
    fullName: text().notNull(),
    email: text(),
    city: text().notNull().default('lahore'),
    photoPath: text(),
    cnicCiphertext: text(),
    cnicHash: text(),
    cnicLast4: text(),
    cnicFrontPath: text(),
    cnicBackPath: text(),
    cnicStatus: enumText(CNIC_STATUSES).notNull().default('none'),
    cnicVerifiedAt: instant(),
    referralCode: text().notNull(),
    referredBy: ref().references(() => users.id),
    /** Private household rating from masiyan (shown to workers on offers). */
    ratingTotal: integer().notNull().default(0),
    ratingCount: integer().notNull().default(0),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('customer_profiles_number_key').on(t.customerNumber),
    uniqueIndex('customer_profiles_referral_code_key').on(t.referralCode),
    uniqueIndex('customer_profiles_cnic_hash_key').on(t.cnicHash),
    oneOf('customer_profiles', t.cnicStatus, CNIC_STATUSES),
  ],
);

export const addresses = table(
  'addresses',
  {
    id: id(),
    customerId: ref()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    label: enumText(ADDRESS_LABELS).notNull().default('home'),
    name: text(),
    line1: text().notNull(),
    areaText: text().notNull(),
    landmark: text(),
    areaId: ref().references(() => areas.id),
    lat: latitude().notNull(),
    lng: longitude().notNull(),
    location: geographyPoint()
      .notNull()
      .generatedAlwaysAs((): ReturnType<typeof pointFrom> =>
        pointFrom(addresses.lat, addresses.lng),
      ),
    isDefault: boolean().notNull().default(false),
    homeType: enumText(HOME_TYPES),
    rooms: smallint(),
    washrooms: smallint(),
    familyMembers: smallint(),
    children: smallint(),
    elderly: smallint(),
    pets: boolean(),
    instructions: text(),
    deletedAt: instant(),
    ...timestamps(),
  },
  (t) => [
    index('addresses_customer_idx').on(t.customerId),
    index('addresses_location_idx').using('gist', t.location),
    uniqueIndex('addresses_one_default_idx')
      .on(t.customerId)
      .where(sql`${t.isDefault} and ${t.deletedAt} is null`),
    oneOf('addresses', t.label, ADDRESS_LABELS),
  ],
);

export const staffProfiles = table(
  'staff_profiles',
  {
    userId: ref()
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    fullName: text().notNull(),
    email: text().notNull(),
    staffRole: enumText(STAFF_ROLES).notNull(),
    areaIds: ref()
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    status: enumText(STAFF_STATUSES).notNull().default('active'),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('staff_profiles_email_key').on(t.email),
    oneOf('staff_profiles', t.staffRole, STAFF_ROLES),
    oneOf('staff_profiles', t.status, STAFF_STATUSES),
  ],
);

export const staffInvites = table(
  'staff_invites',
  {
    id: id(),
    email: text().notNull(),
    fullName: text().notNull(),
    staffRole: enumText(STAFF_ROLES).notNull(),
    areaIds: ref()
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    tokenHash: text().notNull(),
    expiresAt: instant().notNull(),
    invitedBy: ref().references(() => users.id),
    acceptedAt: instant(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('staff_invites_token_key').on(t.tokenHash)],
);

/** Edited permission sets; a role with no rows uses the defaults from `@masi/core`. */
export const rolePermissions = table(
  'role_permissions',
  {
    staffRole: enumText(STAFF_ROLES).notNull(),
    permission: text().notNull(),
    updatedBy: ref().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.staffRole, t.permission] })],
);

export const devices = table(
  'devices',
  {
    id: id(),
    userId: ref()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    platform: enumText(PLATFORMS).notNull(),
    pushToken: text(),
    appVersion: text(),
    fingerprint: text(),
    lastSeenAt: instant().notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('devices_push_token_key').on(t.pushToken),
    index('devices_fingerprint_idx').on(t.fingerprint),
    index('devices_user_idx').on(t.userId),
  ],
);

export const emergencyContacts = table(
  'emergency_contacts',
  {
    id: id(),
    userId: ref()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    relation: enumText(CONTACT_RELATIONS).notNull(),
    phone: text().notNull(),
    isPrimary: boolean().notNull().default(false),
    notifyOnSos: boolean().notNull().default(true),
    notifyOnArrival: boolean().notNull().default(false),
    ...timestamps(),
  },
  (t) => [
    index('emergency_contacts_user_idx').on(t.userId),
    oneOf('emergency_contacts', t.relation, CONTACT_RELATIONS),
  ],
);

export const cityWaitlist = table('city_waitlist', {
  id: id(),
  phone: text().notNull(),
  city: text().notNull(),
  areaText: text(),
  userId: ref().references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
});

/** Denormalised per-user counters (badge numbers) kept off the hot `users` row. */
export const userCounters = table('user_counters', {
  userId: ref()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  unreadNotifications: integer().notNull().default(0),
});
