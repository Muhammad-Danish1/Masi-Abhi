import { ApiError } from '@masi/api-client';
import { errorKind, errorMessage } from './errors';

describe('errorMessage', () => {
  it('uses the broad code when there are no words for the reason', () => {
    const e = new ApiError(409, 'conflict', 'x', 'something.unknown');
    expect(errorMessage(e, 'ur-Latn')).toBe(
      'Yeh pehle hi ho chuka hai ya badal gaya hai. Screen refresh karein.',
    );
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
  });
});
