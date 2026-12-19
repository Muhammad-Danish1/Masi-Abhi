import { randomUUID } from 'node:crypto';
import {
  computeLevel,
  LEVEL_REQUIREMENTS,
  type CheckState,
  type VerificationCheckKind,
} from '@masi/core';
import { nextReference, schema } from '@masi/db';
import type { AppContext } from '../../src/server/context';
import { AREAS, CUSTOMERS, STAFF, WORKERS } from './data';
import type { CatalogRefs } from './catalog';

export interface PeopleRefs {
  staff: Record<string, string>;
  customers: Record<string, { userId: string; addressId: string }>;
  workers: Record<string, string>;
}

const DAY = 24 * 60 * 60_000;
/** The order a-worker-verify walks the checks in. */
const CHECK_ORDER: VerificationCheckKind[] = [
  'documents',
  'nadra',
  'face_match',
  'age',
  'interview',
  'guarantor',
  'references',
  'police',
];

/** ① Staff (one per role), customers with homes, ② workers at every verification stage. */
export async function seedPeople(ctx: AppContext, catalog: CatalogRefs): Promise<PeopleRefs> {
  const { db, crypto } = ctx;
  const now = ctx.clock.now();
  const center = (slug: string) => AREAS.find((a) => a.slug === slug)!.center;

  const staff: Record<string, string> = {};
  for (const member of STAFF) {
    const [user] = await db
      .insert(schema.users)
      .values({ id: randomUUID(), role: 'staff', email: member.email, language: 'en' })
      .returning();
    await db.insert(schema.staffProfiles).values({
      userId: user!.id,
      email: member.email,
      fullName: member.fullName,
      staffRole: member.role,
      status: 'active',
    });
    staff[member.email] = user!.id;
  }

  const customers: PeopleRefs['customers'] = {};
  for (const [index, c] of CUSTOMERS.entries()) {
    const [user] = await db
      .insert(schema.users)
      .values({
        id: randomUUID(),
        role: 'customer',
        phone: c.phone,
        language: c.language ?? 'ur-Latn',
        status: c.status ?? 'active',
        createdAt: new Date(now.getTime() - (90 - index * 7) * DAY),
      })
      .returning();
    const customerNumber = await nextReference(db, 'customer');
    const cnic = c.cnicNumber;
    await db.insert(schema.customerProfiles).values({
      userId: user!.id,
      customerNumber,
      fullName: c.fullName,
      email: c.email,
      referralCode: `${c.fullName.split(' ')[0]!.toUpperCase()}${customerNumber.slice(-4)}`,
      cnicStatus: c.cnic,
      ...(cnic && c.cnic !== 'none'
        ? {
            cnicCiphertext: crypto.encrypt(cnic),
            cnicHash: crypto.hash(cnic),
            cnicLast4: cnic.slice(-4),
            cnicVerifiedAt: c.cnic === 'verified' ? now : null,
          }
        : {}),
    });
    const at = center(c.areaSlug);
    const area = AREAS.find((a) => a.slug === c.areaSlug)!;
    const [address] = await db
      .insert(schema.addresses)
      .values({
        customerId: user!.id,
        label: 'home',
        line1: c.line1,
        areaText: area.name,
        areaId: catalog.areaIds[c.areaSlug],
        // Inside the area, a little off its centre.
        lat: at.lat + 0.001 * ((index % 3) - 1),
        lng: at.lng + 0.001 * ((index % 2) - 0.5),
        isDefault: true,
        homeType: c.home?.type,
        rooms: c.home?.rooms,
        washrooms: c.home?.washrooms,
        familyMembers: c.home?.family,
        children: c.home?.children,
        elderly: c.home?.elderly,
        pets: c.home?.pets,
      })
      .returning();
    customers[c.key] = { userId: user!.id, addressId: address!.id };
  }

  const workers: Record<string, string> = {};
  for (const [index, w] of WORKERS.entries()) {
    const [user] = await db
      .insert(schema.users)
      .values({
        id: randomUUID(),
        role: 'worker',
        phone: w.phone,
        language: w.language ?? 'ur-Latn',
        status: w.status === 'suspended' ? 'suspended' : 'active',
        createdAt: new Date(now.getTime() - (120 - index * 5) * DAY),
      })
      .returning();
    const workerNumber = await nextReference(db, 'worker');
    const home = center(w.areaSlugs[0]!);
    const submittedAt = w.pending
      ? new Date(now.getTime() - w.pending.daysWaiting * DAY - 2 * 60 * 60_000)
      : new Date(now.getTime() - (100 - index * 5) * DAY);
    const approved = w.status === 'approved';
    const checks = checkStatuses(w.level, w.pending?.stage, w.status);
    // The level is always derived from the checks, as the server does.
    const level = computeLevel({
      checks,
      policeValidUntil: w.level >= 3 ? '2027-06-01' : null,
      today: now.toISOString().slice(0, 10),
    });
    await db.insert(schema.workerProfiles).values({
      userId: user!.id,
      workerNumber,
      fullName: w.fullName,
      dateOfBirth: w.dob,
      homeAddress: w.home,
      homeLat: home.lat - 0.004,
      homeLng: home.lng + 0.003,
      cnicCiphertext: crypto.encrypt(w.cnic),
      cnicHash: crypto.hash(w.cnic),
      cnicLast4: w.cnic.slice(-4),
      skills: w.skills,
      experience: w.experience,
      languages: w.languages,
      workTypes: w.workTypes,
      commute: w.commute,
      introText: w.intro,
      level,
      verificationStatus: w.status,
      source: w.source ?? 'app',
      centerId: w.source === 'center' ? catalog.centerIds[0] : null,
      referralCode: workerNumber.replace('-', ''),
      submittedAt,
      reviewStartedAt: w.status === 'in_review' || approved ? submittedAt : null,
      approvedAt: approved ? new Date(submittedAt.getTime() + 2 * DAY) : null,
      rejectedAt: w.status === 'rejected' ? now : null,
      rejectionReason: w.rejectionReason,
      online: w.online ?? false,
      onlineAt: w.online ? now : null,
      ...(w.online
        ? { lastLat: home.lat + 0.002, lastLng: home.lng - 0.002, lastLocationAt: now }
        : {}),
      ratingTotal: w.rating?.total ?? 0,
      ratingCount: w.rating?.count ?? 0,
      jobsCompleted: w.jobs ?? 0,
      offersReceived: Math.round((w.jobs ?? 0) * 1.2),
      offersAccepted: w.jobs ?? 0,
      attendanceRateBps: approved ? 9_600 : null,
    });
    workers[w.key] = user!.id;

    const areaIds = w.areaSlugs.map((slug) => catalog.areaIds[slug]!);
    if (areaIds.length > 0) {
      await db
        .insert(schema.workerAreas)
        .values(areaIds.map((areaId) => ({ workerId: user!.id, areaId })));
    }
    // Mon–Sat mornings and afternoons; full-day/live-in workers also evenings.
    const blocks = w.workTypes.some((t) => t === 'full_day' || t === 'live_in')
      ? (['morning', 'afternoon', 'evening'] as const)
      : (['morning', 'afternoon'] as const);
    await db.insert(schema.workerAvailability).values(
      [1, 2, 3, 4, 5, 6, 7].flatMap((weekday) =>
        (['morning', 'afternoon', 'evening'] as const).map((block) => ({
          workerId: user!.id,
          weekday,
          block,
          available: weekday !== 7 && (blocks as readonly string[]).includes(block),
        })),
      ),
    );

    await db.insert(schema.verificationChecks).values(
      Object.entries(checks).map(([kind, status]) => ({
        workerId: user!.id,
        kind: kind as VerificationCheckKind,
        status,
        result:
          w.pending && kind === w.pending.stage
            ? { note: w.pending.note }
            : kind === 'nadra' && status === 'passed'
              ? { reference: `FAKE-NADRA-${w.cnic.slice(-4)}` }
              : {},
        completedAt: status === 'passed' || status === 'failed' ? submittedAt : null,
      })),
    );
    if (level >= 3) {
      await db.insert(schema.policeCertificates).values({
        workerId: user!.id,
        source: 'arranged',
        status: 'issued',
        issuedOn: '2026-06-01',
        validUntil: '2027-06-01',
      });
    }
  }

  return { staff, customers, workers };
}

/** Check statuses consistent with the worker's level and current queue stage. */
function checkStatuses(level: number, stage: string | undefined, status: string): CheckState {
  if (status === 'draft') return {};
  if (status === 'rejected') return { documents: 'passed', age: 'failed' };
  const result: CheckState = {};
  if (stage) {
    let reached = false;
    for (const kind of CHECK_ORDER) {
      if (kind === stage) {
        result[kind] = status === 'needs_fix' ? 'failed' : 'in_progress';
        reached = true;
      } else {
        result[kind] = reached ? 'pending' : 'passed';
      }
    }
    return result;
  }
  const passed = new Set<VerificationCheckKind>([
    ...(level >= 1 ? LEVEL_REQUIREMENTS[1] : []),
    ...(level >= 2 ? LEVEL_REQUIREMENTS[2] : []),
    ...(level >= 3 ? LEVEL_REQUIREMENTS[3] : []),
  ]);
  for (const kind of CHECK_ORDER) result[kind] = passed.has(kind) ? 'passed' : 'pending';
  return result;
}
