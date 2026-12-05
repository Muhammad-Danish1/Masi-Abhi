/**
 * Outside services behind small interfaces. Vendors (SMS gateway, JazzCash,
 * NADRA verification …) are chosen later; until then `fakes.ts` implements
 * every interface with deterministic behaviour that tests rely on.
 */

export type WalletMethod = 'jazzcash' | 'easypaisa';
export type PaymentMethodKind = WalletMethod | 'card';

export interface ChargeRequest {
  method: PaymentMethodKind;
  amountPaisa: number;
  /** Wallet MSISDN or a stored card token. */
  account: string;
  /** Our payment reference (MA-TX-…), used as the provider's merchant reference. */
  reference: string;
}

export type ChargeStatus = 'succeeded' | 'failed' | 'awaiting_approval' | 'expired';

export interface ChargeResult {
  status: ChargeStatus;
  providerRef: string;
  /** For wallet approvals: when the customer's in-app approval lapses. */
  expiresAt?: Date;
  failureReason?: string;
}

export interface PaymentGateway {
  charge(request: ChargeRequest): Promise<ChargeResult>;
  status(providerRef: string): Promise<ChargeResult>;
  refund(providerRef: string, amountPaisa: number): Promise<{ refundRef: string }>;
  tokenizeCard(card: { number: string; expiry: string; cvc: string }): Promise<{
    token: string;
    brand: string;
    last4: string;
  }>;
  linkWallet(method: WalletMethod, msisdn: string): Promise<{ accountTitle: string }>;
  /**
   * Checks a callback's signature and returns the provider reference it is
   * about (null when the signature is invalid). The status is then re-read
   * with `status()`, never taken from the body.
   */
  parseCallback(headers: Record<string, string>, body: string): { providerRef: string } | null;
}

export interface PayoutGateway {
  send(request: {
    method: string;
    account: string;
    amountPaisa: number;
    reference: string;
  }): Promise<{
    status: 'paid' | 'pending' | 'failed';
    providerRef: string;
    failureReason?: string;
  }>;
  /**
   * Title fetch: the name the account is registered to, or null when it does
   * not exist. `expectedName` is ignored by real providers; the fake echoes it
   * so local accounts verify.
   */
  verifyAccount(
    method: string,
    account: string,
    expectedName?: string,
  ): Promise<{ accountTitle: string } | null>;
  /**
   * Checks a callback's signature and reads it. Returns null when the
   * signature is invalid.
   */
  parseCallback(
    headers: Record<string, string>,
    body: string,
  ): {
    providerRef: string;
    status: 'paid' | 'failed';
    failureReason?: string;
  } | null;
}

export interface Messaging {
  sms(to: string, text: string): Promise<{ messageId: string }>;
  whatsapp(
    to: string,
    template: string,
    params: Record<string, string>,
  ): Promise<{ messageId: string }>;
  voice(to: string, text: string): Promise<{ messageId: string }>;
  email(to: string, subject: string, body: string): Promise<{ messageId: string }>;
  /** An inbound WhatsApp message (a-crm), or null when the signature doesn't verify. */
  parseInbound(headers: Record<string, string>, body: string): InboundMessage | null;
}

export interface InboundMessage {
  from: string;
  messageId: string;
  text: string | null;
  /** Voice note already stored in the `media` bucket. */
  voicePath: string | null;
}

export interface PushMessage {
  title: string;
  body: string;
  data?: Record<string, string>;
  /** Android channel: `alerts` (default) or `jobs` (loud alarm for new job offers). */
  channel?: 'alerts' | 'jobs';
}

export interface Push {
  /** Returns the tokens the push service reports as no longer valid. */
  send(tokens: string[], message: PushMessage): Promise<{ invalidTokens: string[] }>;
}

export interface IdentityCheck {
  verifyCnic(input: { cnic: string; name: string; dateOfBirth: string }): Promise<{
    match: boolean;
    nameMatch: boolean;
    dobMatch: boolean;
    reference: string;
  }>;
  faceMatch(selfiePath: string, cnicFrontPath: string): Promise<{ score: number }>;
}

export interface CallMasking {
  createSession(
    caller: string,
    callee: string,
    context: string,
  ): Promise<{ sessionId: string; virtualNumber: string }>;
  /** A call status callback, or null when the signature doesn't verify. */
  parseCallback(headers: Record<string, string>, body: string): CallEvent | null;
}

export interface CallEvent {
  sessionId: string;
  status: 'ringing' | 'connected' | 'completed' | 'failed' | 'missed';
  durationSeconds: number | null;
  recordingPath: string | null;
}

export type StorageBucket = 'identity' | 'media' | 'documents' | 'public';

export interface Storage {
  createUploadUrl(
    bucket: StorageBucket,
    path: string,
    contentType: string,
  ): Promise<{ uploadUrl: string; expiresAt: Date }>;
  createDownloadUrl(bucket: StorageBucket, path: string, ttlSeconds: number): Promise<string>;
  exists(bucket: StorageBucket, path: string): Promise<boolean>;
  put(bucket: StorageBucket, path: string, body: Uint8Array, contentType: string): Promise<void>;
}

export interface Realtime {
  broadcast(topic: string, event: string, payload: Record<string, unknown>): Promise<void>;
}

export interface Maps {
  eta(
    from: { lat: number; lng: number },
    to: { lat: number; lng: number },
    mode: 'walk' | 'rickshaw' | 'bus' | 'own',
  ): Promise<{ minutes: number; meters: number }>;
}

export interface Documents {
  /** Renders a PDF into the `documents` bucket and returns its path. */
  renderPdf(
    template: string,
    data: Record<string, unknown>,
    language: string,
    path: string,
  ): Promise<string>;
}

export interface AuthAdmin {
  /** Creates a phone-OTP user (Center registration); returns the existing id if the phone has one. */
  createPhoneUser(phone: string): Promise<{ userId: string }>;
  inviteStaff(email: string, redirectTo: string): Promise<{ userId: string }>;
  deleteUser(userId: string): Promise<void>;
  signOut(userId: string): Promise<void>;
}

export interface Providers {
  payments: PaymentGateway;
  payouts: PayoutGateway;
  messaging: Messaging;
  push: Push;
  identity: IdentityCheck;
  calls: CallMasking;
  storage: Storage;
  realtime: Realtime;
  maps: Maps;
  documents: Documents;
  authAdmin: AuthAdmin;
}
