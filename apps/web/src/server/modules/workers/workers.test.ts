import type { ApiError } from '@masi/api-client';
import { identity, workers } from '@masi/contracts';
import { schema } from '@masi/db';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { UploadPurpose } from '@masi/core';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
let admin: { id: string };
let areaId: string;
let centerId: string;

beforeAll(async () => {
  // Saturday 21 Nov 2026, 10:00 PKT.
  h = await createHarness({ now: '2026-11-21T05:00:00.000Z' });
  admin = await h.factories.staff('verification', { fullName: 'Rabia Verifier' });
  areaId = (await h.factories.area({ name: 'DHA Phase 5' })).id;
  centerId = (await h.factories.center()).id;
});
afterAll(() => h.close());

const rejection = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error('expected the call to fail');
    },
    (error: unknown) => error as ApiError,
  );

async function upload(userId: string, purpose: UploadPurpose, contentType = 'image/jpeg') {
  const ticket = await h
    .as(userId)
    .call(identity.createUpload, { input: { purpose, contentType, sizeBytes: 100_000 } });
  h.fakes.upload(ticket.bucket as 'identity', ticket.path, contentType);
  return ticket.path;
}

/** Walks a new worker through every registration step. */
async function register(options: { dateOfBirth?: string; cnic?: string } = {}) {
  const user = await h.factories.user({ role: 'worker' });
  const api = h.as(user.id);
  await api.call(workers.savePersonal, {
    input: {
      fullName: 'Shazia Bibi',
      dateOfBirth: options.dateOfBirth ?? '1990-03-14',
      homeAddress: 'Street 9, Bhatta Chowk',
      homeLat: 31.45,
      homeLng: 74.41,
    },
  });
  await api.call(workers.saveIdentity, {
    input: {
      cnic: options.cnic ?? `35202-${String(Math.floor(Math.random() * 1e7)).padStart(7, '1')}-5`,
      cnicFrontPath: await upload(user.id, 'cnic_front'),
      cnicBackPath: await upload(user.id, 'cnic_back'),
      selfiePath: await upload(user.id, 'selfie'),
    },
  });
  await api.call(workers.saveSkills, {
    input: {
      skills: ['jharu_pocha', 'bartan', 'bachay'],
      experience: '3_5',
      languages: ['urdu', 'punjabi'],
    },
  });
  await api.call(workers.saveWork, {
    input: {
      workTypes: ['part_time', 'one_time'],
      commute: 'rickshaw',
      availability: [
        { weekday: 1, block: 'morning', available: true },
        { weekday: 2, block: 'morning', available: true },
      ],
    },
  });
  await api.call(workers.saveGuarantor, {
    input: {
      name: 'Muhammad Akram',
      relation: 'brother',
      phone: '0301 7654321',
      cnic: '3520298765431',
    },
  });
  await api.call(workers.addReference, {
    input: { name: 'Begum Saeed', phone: '0321 1111222', employerArea: 'Gulberg', years: 4 },
  });
  await api.call(workers.addReference, {
    input: { name: 'Mrs Rizvi', phone: '0321 1111333', employerArea: 'DHA', years: 2 },
  });
  const registration = await api.call(workers.saveAreas, { input: { areaIds: [areaId] } });
  return { user, api, registration };
}

describe('registration', () => {
  it('tracks steps, enforces order and only accepts own uploads', async () => {
    const user = await h.factories.user({ role: 'worker' });
    const api = h.as(user.id);
    const empty = await api.call(workers.getRegistration);
    expect(empty).toMatchObject({ status: 'draft', canSubmit: false, personal: null });
    expect(empty.steps).toMatchObject({ personal: 'todo', police: 'optional' });

    const early = await rejection(
      api.call(workers.saveSkills, {
        input: { skills: ['bartan'], experience: 'lt1', languages: ['urdu'] },
      }),
    );
    expect(early.reason).toBe('registration.personal_first');

    const { registration } = await register();
    expect(registration.steps).toEqual({
      personal: 'done',
      identity: 'done',
      skills: 'done',
      work: 'done',
      guarantor: 'done',
      police: 'optional',
      areas: 'done',
    });
    expect(registration.canSubmit).toBe(true);
    expect(registration.workerNumber).toMatch(/^WK-\d+$/);
    expect(registration.identity.cnicMasked).toMatch(/^35202-•+-5$/);
    expect(registration.guarantor).toMatchObject({
      phone: '+923017654321',
      cnicMasked: '35202-•••••••-1',
    });
    expect(registration.work.availability.filter((s) => s.available)).toHaveLength(2);
  });

  it('refuses a CNIC already registered by another worker', async () => {
    const cnic = '3520211111117';
    await register({ cnic });
    const other = await h.factories.user({ role: 'worker' });
    const api = h.as(other.id);
    await api.call(workers.savePersonal, {
      input: {
        fullName: 'Copy Cat',
        dateOfBirth: '1992-01-01',
        homeAddress: 'Somewhere',
        homeLat: 31.4,
        homeLng: 74.3,
      },
    });
    const error = await rejection(
      api.call(workers.saveIdentity, {
        input: {
          cnic,
          cnicFrontPath: await upload(other.id, 'cnic_front'),
          cnicBackPath: await upload(other.id, 'cnic_back'),
          selfiePath: await upload(other.id, 'selfie'),
        },
      }),
    );
    expect(error.reason).toBe('worker.cnic_taken');
  });

  it('auto-rejects under-age workers and blocks the CNIC', async () => {
    const { api, user } = await register({ dateOfBirth: '2010-01-01' });
    const result = await api.call(workers.submitRegistration);
    expect(result.status).toBe('rejected');
    const [profile] = await h.ctx.db
      .select()
      .from(schema.workerProfiles)
      .where(eq(schema.workerProfiles.userId, user.id));
    const [blocked] = await h.ctx.db
      .select()
      .from(schema.blockedIdentifiers)
      .where(
        and(
          eq(schema.blockedIdentifiers.kind, 'cnic_hash'),
          eq(schema.blockedIdentifiers.value, profile!.cnicHash!),
        ),
      );
    expect(blocked?.reason).toContain('under age');
  });
});

describe('verification to approval', () => {
  it('goes submit → review → fix → resubmit → approve, with levels derived from checks', async () => {
    const { api, user } = await register();
    const submitted = await api.call(workers.submitRegistration);
    expect(submitted.status).toBe('submitted');
    expect(submitted.canSubmit).toBe(false);
    const locked = await rejection(api.call(workers.saveAreas, { input: { areaIds: [areaId] } }));
    expect(locked.reason).toBe('registration.locked');

    const status = await api.call(workers.getVerification);
    expect(Object.fromEntries(status.checks.map((c) => [c.kind, c.status]))).toMatchObject({
      age: 'passed',
      nadra: 'passed',
      face_match: 'passed',
      documents: 'pending',
      interview: 'pending',
    });

    const staff = h.as(admin.id);
    const queue = await staff.call(workers.listWorkers, { input: { queue: 'queue' } });
    expect(queue.items.map((w) => w.userId)).toContain(user.id);
    expect(queue.counts.queue).toBeGreaterThanOrEqual(1);

    let detail = await staff.call(workers.openVerification, { params: { workerId: user.id } });
    expect(detail.verificationStatus).toBe('in_review');
    expect(detail.stage).toBe('documents');

    // The selfie is blurry: send back.
    const selfie = detail.documents.find((d) => d.kind === 'selfie')!;
    await staff.call(workers.reviewDocument, {
      params: { workerId: user.id, documentId: selfie.id },
      input: { decision: 'reject', reason: 'Chehra saaf nahi' },
    });
    detail = await staff.call(workers.sendBack, {
      params: { workerId: user.id },
      input: {
        items: [{ code: 'selfie', message: 'Roshni mein dobara selfie lein' }],
        voice: true,
      },
    });
    expect(detail.verificationStatus).toBe('needs_fix');
    await h.flush();
    expect(h.fakes.sent.messages.filter((m) => m.channel === 'voice').at(-1)?.text).toContain(
      'Roshni mein',
    );

    const fix = await api.call(workers.getRegistration);
    expect(fix.fixRequest?.items[0]?.code).toBe('selfie');
    expect(fix.steps.identity).toBe('todo');

    // She retakes the selfie and resubmits.
    const current = await h.ctx.db
      .select()
      .from(schema.workerDocuments)
      .where(eq(schema.workerDocuments.workerId, user.id));
    const pathOf = (kind: string) => current.find((d) => d.kind === kind && !d.supersededAt)!.path;
    const profile = (
      await h.ctx.db
        .select()
        .from(schema.workerProfiles)
        .where(eq(schema.workerProfiles.userId, user.id))
    )[0]!;
    await api.call(workers.saveIdentity, {
      input: {
        cnic: h.ctx.crypto.decrypt(profile.cnicCiphertext!),
        cnicFrontPath: pathOf('cnic_front'),
        cnicBackPath: pathOf('cnic_back'),
        selfiePath: await upload(user.id, 'selfie'),
      },
    });
    expect((await api.call(workers.submitRegistration)).fixRequest).toBeNull();

    detail = await staff.call(workers.openVerification, { params: { workerId: user.id } });
    for (const doc of detail.documents.filter((d) =>
      ['cnic_front', 'cnic_back', 'selfie'].includes(d.kind),
    )) {
      await staff.call(workers.reviewDocument, {
        params: { workerId: user.id, documentId: doc.id },
        input: { decision: 'accept' },
      });
    }

    const notYet = await rejection(
      staff.call(workers.approveWorker, { params: { workerId: user.id } }),
    );
    expect(notYet).toMatchObject({
      reason: 'worker.level_too_low',
      details: { missing: ['interview'] },
    });

    // Interview: she books a Center slot, staff records the outcome.
    const slots = await api.call(workers.getInterviewSlots);
    const slot = slots.centers.find((c) => c.id === centerId)!.slots[0]!;
    const booked = await api.call(workers.bookInterview, {
      input: { mode: 'center', centerId, scheduledAt: slot },
    });
    expect(booked.center?.id).toBe(centerId);
    detail = await staff.call(workers.completeInterview, {
      params: { interviewId: booked.id },
      input: { outcome: 'passed', farePaidPaisa: 30_000 },
    });
    expect(detail.level).toBe(1);

    detail = await staff.call(workers.approveWorker, { params: { workerId: user.id } });
    expect(detail).toMatchObject({ verificationStatus: 'approved', level: 1, stage: 'guarantor' });

    // Calls to the guarantor and two references unlock level 2.
    for (const contact of detail.contacts) {
      detail = await staff.call(workers.recordContactResult, {
        params: { workerId: user.id, contactId: contact.id },
        input: {
          callStatus: contact.kind === 'guarantor' ? 'verified' : 'positive',
          notes: 'Achhi hai',
        },
      });
    }
    expect(detail.level).toBe(2);

    // Masi Abhi arranges the police certificate → level 3.
    detail = await staff.call(workers.updatePoliceCertificate, {
      params: { workerId: user.id },
      input: { status: 'issued', issuedOn: '2026-11-20', policeStation: 'DHA Police Station' },
    });
    expect(detail).toMatchObject({
      level: 3,
      police: { status: 'issued', validUntil: '2027-11-20' },
    });

    const notifications = await h.ctx.db
      .select({ type: schema.notifications.type })
      .from(schema.notifications)
      .where(eq(schema.notifications.userId, user.id));
    expect(notifications.map((n) => n.type)).toEqual(
      expect.arrayContaining([
        'worker.submitted',
        'worker.fix_requested',
        'worker.interview_booked',
        'worker.approved',
        'worker.level_up',
        'worker.police_issued',
      ]),
    );

    const me = await api.call(identity.getMe);
    expect(me.worker).toMatchObject({ level: 3, verificationStatus: 'approved' });

    const logs = await h.ctx.db
      .select()
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.entityId, user.id));
    expect(logs.map((l) => l.action)).toEqual(
      expect.arrayContaining(['worker.review_started', 'worker.approved', 'document.rejected']),
    );
  });

  it('rejects permanently and blacklists CNIC and phone', async () => {
    const { api, user } = await register();
    await api.call(workers.submitRegistration);
    const detail = await h.as(admin.id).call(workers.rejectWorker, {
      params: { workerId: user.id },
      input: { reason: 'Jaali CNIC' },
    });
    expect(detail).toMatchObject({ verificationStatus: 'rejected', rejectionReason: 'Jaali CNIC' });
    const blocked = await h.ctx.db.select().from(schema.blockedIdentifiers);
    expect(blocked.map((b) => b.value)).toContain(user.phone);
    const status = await api.call(workers.getVerification);
    expect(status.rejectionReason).toBe('Jaali CNIC');
  });

  it('audits document views', async () => {
    const { api, user } = await register();
    await api.call(workers.submitRegistration);
    const detail = await h.as(admin.id).call(workers.getWorker, { params: { workerId: user.id } });
    const doc = detail.documents[0]!;
    const { url } = await h
      .as(admin.id)
      .call(workers.documentUrl, { params: { documentId: doc.id } });
    expect(url).toContain(user.id);
    const [log] = await h.ctx.db
      .select()
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.action, 'document.viewed'));
    expect(log?.actorId).toBe(admin.id);

    const support = await h.factories.staff('support_agent');
    const denied = await rejection(
      h.as(support.id).call(workers.documentUrl, { params: { documentId: doc.id } }),
    );
    expect(denied.reason).toBe('auth.missing_permission');
  });
});

describe('center registration', () => {
  it('creates the account and texts her the app link', async () => {
    const ops = await h.factories.staff('operations_manager');
    const detail = await h.as(ops.id).call(workers.registerAtCenter, {
      input: {
        phone: '0333 4445556',
        fullName: 'Nasreen Akhtar',
        dateOfBirth: '1985-07-01',
        cnic: '35201-5555555-2',
        centerId,
        skills: ['khana'],
        areaIds: [areaId],
      },
    });
    expect(detail).toMatchObject({
      source: 'center',
      verificationStatus: 'draft',
      areas: ['DHA Phase 5'],
    });
    await h.flush();
    expect(
      h.fakes.sent.messages
        .filter((m) => m.to === '+923334445556')
        .map((m) => m.channel)
        .sort(),
    ).toEqual(['sms', 'voice']);
    const again = await rejection(
      h.as(ops.id).call(workers.registerAtCenter, {
        input: {
          phone: '03334445556',
          fullName: 'Nasreen',
          dateOfBirth: '1985-07-01',
          cnic: '3520155555553',
          centerId,
        },
      }),
    );
    expect(again.reason).toBe('user.phone_taken');
  });
});

describe('availability and profile', () => {
  it('saves the weekly grid, busy days and her own households', async () => {
    const worker = await h.factories.worker({ level: 1, areaIds: [areaId] });
    const api = h.as(worker.id);
    const saved = await api.call(workers.saveAvailability, {
      input: {
        slots: [{ weekday: 3, block: 'evening', available: true }],
        busyDates: ['2026-11-20', '2026-11-25'],
        households: [
          { label: 'Begum Saeed', weekdays: [1, 3, 5], startTime: '08:00', endTime: '11:00' },
        ],
      },
    });
    expect(saved.slots).toHaveLength(21);
    expect(saved.slots.filter((s) => s.available)).toEqual([
      { weekday: 3, block: 'evening', available: true },
    ]);
    expect(saved.busyDates).toEqual(['2026-11-25']);
    expect(saved.households[0]).toMatchObject({
      weekdays: [1, 3, 5],
      startTime: '08:00',
      endTime: '11:00',
    });

    const profile = await api.call(workers.getProfile);
    expect(profile).toMatchObject({
      level: 1,
      areas: [{ id: areaId, name: 'DHA Phase 5' }],
      rating: null,
    });
  });
});
