import { randomUUID } from 'node:crypto';
import type { Clock } from '@masi/core';
import type { ChargeResult, PaymentGateway, Providers, PushMessage, StorageBucket } from './types';

/**
 * In-memory implementations of every provider, used locally and in tests
 * until real vendors are wired. Behaviour is deterministic so tests can force
 * failures (see `docs/backend/10-jobs-webhooks-providers.md`).
 */

export interface SentMessage {
  channel: 'sms' | 'whatsapp' | 'voice' | 'email';
  to: string;
  text: string;
  template?: string;
  params?: Record<string, string>;
  /** When the fake "sent" it (dev SMS inbox). */
  at?: Date;
}

export interface FakeProviders extends Providers {
  /** Everything the fakes recorded, for assertions. */
  sent: {
    messages: SentMessage[];
    pushes: { tokens: string[]; message: PushMessage }[];
    broadcasts: { topic: string; event: string; payload: Record<string, unknown> }[];
    /** Users whose sessions were revoked (blacklist). */
    signedOut: string[];
  };
  /** Objects "uploaded" to storage, keyed `bucket/path`. */
  objects: Map<string, { contentType: string; size: number }>;
  /** Simulates the app uploading a file to a signed URL. */
  upload(bucket: StorageBucket, path: string, contentType?: string): void;
  /** Simulates the customer approving (or rejecting) a wallet-app payment. */
  resolveWalletApproval(providerRef: string, approved: boolean): void;
  /** Push tokens the push service should report as invalid. */
  invalidPushTokens: Set<string>;
  /** Account titles the payout provider reports, by account number (default: the expected name). */
  payoutTitles: Map<string, string>;
  /** Payout account numbers whose transfers stay pending until a callback. */
  pendingPayoutAccounts: Set<string>;
}

const WALLET_APPROVAL_SECONDS = 120;
/** Fake callbacks are "signed" with this header value. */
export const FAKE_CALLBACK_SIGNATURE = 'fake-valid-signature';

function parseFakeCallback(headers: Record<string, string>, body: string) {
  if (headers['x-fake-signature'] !== FAKE_CALLBACK_SIGNATURE) return null;
  try {
    return JSON.parse(body) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function fakePayments(clock: Clock): PaymentGateway & {
  resolve(ref: string, approved: boolean): void;
} {
  const charges = new Map<string, ChargeResult>();
  return {
    async charge({ method, amountPaisa, account }) {
      const providerRef = `FAKE-PAY-${randomUUID().slice(0, 8)}`;
      let result: ChargeResult;
      if (amountPaisa % 100 === 13) {
        result = { status: 'failed', providerRef, failureReason: 'insufficient_funds' };
      } else if (account.endsWith('000')) {
        result = { status: 'expired', providerRef, failureReason: 'approval_timeout' };
      } else if (method === 'jazzcash' || method === 'easypaisa') {
        result = {
          status: 'awaiting_approval',
          providerRef,
          expiresAt: new Date(clock.now().getTime() + WALLET_APPROVAL_SECONDS * 1000),
        };
      } else {
        result = { status: 'succeeded', providerRef };
      }
      charges.set(providerRef, result);
      return result;
    },
    async status(providerRef) {
      const found = charges.get(providerRef);
      if (!found) return { status: 'failed', providerRef, failureReason: 'unknown_reference' };
      if (
        found.status === 'awaiting_approval' &&
        found.expiresAt &&
        found.expiresAt <= clock.now()
      ) {
        return { ...found, status: 'expired' };
      }
      return found;
    },
    async refund(providerRef) {
      return { refundRef: `FAKE-REF-${providerRef.slice(-8)}` };
    },
    async tokenizeCard({ number }) {
      const last4 = number.slice(-4);
      return {
        token: `tok_${randomUUID()}`,
        brand: number.startsWith('4') ? 'visa' : 'mastercard',
        last4,
      };
    },
    async linkWallet(_method, msisdn) {
      return { accountTitle: `Account ${msisdn.slice(-4)}` };
    },
    parseCallback(headers, body) {
      const parsed = parseFakeCallback(headers, body);
      return typeof parsed?.providerRef === 'string' ? { providerRef: parsed.providerRef } : null;
    },
    resolve(ref, approved) {
      const found = charges.get(ref);
      if (!found) throw new Error(`Unknown fake charge ${ref}`);
      charges.set(ref, {
        ...found,
        status: approved ? 'succeeded' : 'failed',
        failureReason: approved ? undefined : 'declined',
      });
    },
  };
}

export function createFakeProviders(clock: Clock): FakeProviders {
  const sent: FakeProviders['sent'] = { messages: [], pushes: [], broadcasts: [], signedOut: [] };
  const objects = new Map<string, { contentType: string; size: number }>();
  const invalidPushTokens = new Set<string>();
  const payoutTitles = new Map<string, string>();
  const pendingPayoutAccounts = new Set<string>();
  const payments = fakePayments(clock);
  const id = () => randomUUID();

  return {
    sent,
    objects,
    invalidPushTokens,
    payoutTitles,
    pendingPayoutAccounts,
    upload(bucket, path, contentType = 'image/jpeg') {
      objects.set(`${bucket}/${path}`, { contentType, size: 1024 });
    },
    resolveWalletApproval: (ref, approved) => payments.resolve(ref, approved),

    payments,
    payouts: {
      async send({ account }) {
        const providerRef = `FAKE-PO-${id().slice(0, 8)}`;
        if (account.endsWith('999')) {
          return { status: 'failed', providerRef, failureReason: 'account_closed' };
        }
        return pendingPayoutAccounts.has(account)
          ? { status: 'pending', providerRef }
          : { status: 'paid', providerRef };
      },
      async verifyAccount(_method, account, expectedName) {
        if (account.endsWith('999')) return null;
        return {
          accountTitle: payoutTitles.get(account) ?? expectedName ?? `Account ${account.slice(-4)}`,
        };
      },
      parseCallback(headers, body) {
        const parsed = parseFakeCallback(headers, body);
        if (typeof parsed?.providerRef !== 'string') return null;
        if (parsed.status !== 'paid' && parsed.status !== 'failed') return null;
        return {
          providerRef: parsed.providerRef,
          status: parsed.status,
          failureReason:
            typeof parsed.failureReason === 'string' ? parsed.failureReason : undefined,
        };
      },
    },
    messaging: {
      async sms(to, text) {
        sent.messages.push({ channel: 'sms', to, text, at: clock.now() });
        return { messageId: id() };
      },
      async whatsapp(to, template, params) {
        sent.messages.push({
          channel: 'whatsapp',
          to,
          text: template,
          template,
          params,
          at: clock.now(),
        });
        return { messageId: id() };
      },
      async voice(to, text) {
        sent.messages.push({ channel: 'voice', to, text, at: clock.now() });
        return { messageId: id() };
      },
      async email(to, subject, body) {
        sent.messages.push({
          channel: 'email',
          to,
          text: `${subject}\n\n${body}`,
          at: clock.now(),
        });
        return { messageId: id() };
      },
      parseInbound(headers, body) {
        const parsed = parseFakeCallback(headers, body);
        if (typeof parsed?.from !== 'string' || typeof parsed.messageId !== 'string') return null;
        return {
          from: parsed.from,
          messageId: parsed.messageId,
          text: typeof parsed.text === 'string' ? parsed.text : null,
          voicePath: typeof parsed.voicePath === 'string' ? parsed.voicePath : null,
        };
      },
    },
    push: {
      async send(tokens, message) {
        sent.pushes.push({ tokens, message });
        return { invalidTokens: tokens.filter((t) => invalidPushTokens.has(t)) };
      },
    },
    identity: {
      async verifyCnic({ cnic }) {
        const match = !cnic.endsWith('0');
        return {
          match,
          nameMatch: match,
          dobMatch: match,
          reference: `FAKE-NADRA-${cnic.slice(-4)}`,
        };
      },
      async faceMatch() {
        return { score: 96 };
      },
    },
    calls: {
      async createSession() {
        const n = String(Math.floor(Math.random() * 10_000)).padStart(4, '0');
        return { sessionId: id(), virtualNumber: `+924211110${n}`.slice(0, 13) };
      },
      parseCallback(headers, body) {
        const parsed = parseFakeCallback(headers, body);
        const status = parsed?.status;
        if (typeof parsed?.sessionId !== 'string' || typeof status !== 'string') return null;
        if (!['ringing', 'connected', 'completed', 'failed', 'missed'].includes(status))
          return null;
        return {
          sessionId: parsed.sessionId,
          status: status as 'ringing' | 'connected' | 'completed' | 'failed' | 'missed',
          durationSeconds:
            typeof parsed.durationSeconds === 'number' ? parsed.durationSeconds : null,
          recordingPath: typeof parsed.recordingPath === 'string' ? parsed.recordingPath : null,
        };
      },
    },
    storage: {
      async createUploadUrl(bucket, path) {
        return {
          uploadUrl: `https://storage.fake/${bucket}/${path}?token=${id()}`,
          expiresAt: new Date(clock.now().getTime() + 10 * 60_000),
        };
      },
      async createDownloadUrl(bucket, path, ttlSeconds) {
        return `https://storage.fake/${bucket}/${path}?expires=${ttlSeconds}`;
      },
      async exists(bucket, path) {
        return objects.has(`${bucket}/${path}`);
      },
      async put(bucket, path, body, contentType) {
        objects.set(`${bucket}/${path}`, { contentType, size: body.byteLength });
      },
    },
    realtime: {
      async broadcast(topic, event, payload) {
        sent.broadcasts.push({ topic, event, payload });
      },
    },
    maps: {
      async eta(from, to) {
        const meters = Math.round(haversineMeters(from, to) * 1.4);
        return { meters, minutes: Math.max(1, Math.round(meters / 300)) };
      },
    },
    documents: {
      async renderPdf(_template, _data, _language, path) {
        objects.set(`documents/${path}`, { contentType: 'application/pdf', size: 1 });
        return path;
      },
    },
    authAdmin: {
      async createPhoneUser() {
        return { userId: id() };
      },
      async inviteStaff() {
        return { userId: id() };
      },
      async deleteUser() {},
      async signOut(userId) {
        sent.signedOut.push(userId);
      },
    },
  };
}

/** Great-circle distance in metres. */
export function haversineMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}
