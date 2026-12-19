import { ApiError } from '@masi/api-client';
import { errorKind, errorMessage, fieldErrors } from './errors';

describe('errorMessage', () => {
  it('uses the broad code when there are no words for the reason', () => {
    const e = new ApiError(409, 'conflict', 'x', 'something.unknown');
    expect(errorMessage(e, 'ur-Latn')).toBe(
      'Yeh pehle hi ho chuka hai ya badal gaya hai. Screen refresh karein.',
    );
  });

  it('speaks the reason in the app language (Urdu is RTL text)', () => {
    const e = new ApiError(400, 'bad_request', 'x', 'wallet.insufficient_balance');
    expect(errorMessage(e, 'ur-Latn')).toMatch(/^Wallet mein paise kam hain/);
    expect(errorMessage(e, 'en')).toMatch(/^Not enough money in your wallet/);
    expect(errorMessage(e, 'ur')).toMatch(/^والٹ میں رقم کم ہے/);
  });

  it('tells offline and timeout apart', () => {
    expect(errorMessage(new ApiError(0, 'network', 'x'), 'en')).toBe('No internet connection');
    expect(errorMessage(new ApiError(0, 'network', 'x', 'network.timeout'), 'en')).toBe(
      'The network is very slow. Please try again.',
    );
  });

  it('falls back to a generic sentence for unknown errors', () => {
    expect(errorMessage(new Error('boom'), 'ur-Latn')).toBe(
      'Kuch ghalat ho gaya. Dobara koshish karein.',
    );
  });
});

describe('errorKind', () => {
  it('classifies failures', () => {
    expect(errorKind(new ApiError(401, 'unauthorized', 'x'))).toBe('session');
    expect(errorKind(new ApiError(403, 'forbidden', 'x', 'auth.blocked'))).toBe('blocked');
    expect(errorKind(new ApiError(503, 'internal', 'x'))).toBe('server');
    expect(errorKind(new ApiError(0, 'network', 'x'))).toBe('offline');
    expect(errorKind(new ApiError(0, 'network', 'x', 'network.timeout'))).toBe('timeout');
    expect(errorKind(new ApiError(403, 'forbidden', 'x', 'worker.suspended'))).toBe('blocked');
  });
});

describe('fieldErrors', () => {
  it('maps validation issues by field path', () => {
    const e = new ApiError(400, 'validation_failed', 'x', 'input.invalid', {
      issues: [{ path: 'fullName', message: 'Too short' }],
    });
    expect(fieldErrors(e)).toEqual({ fullName: 'Too short' });
    expect(fieldErrors(new Error('x'))).toEqual({});
  });
});
