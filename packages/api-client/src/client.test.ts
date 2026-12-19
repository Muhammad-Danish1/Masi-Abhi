import { endpoint } from '@masi/contracts';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ApiError, createApiClient } from './index';

const getThing = endpoint({
  method: 'GET',
  path: '/v1/things/:thingId',
  audience: 'customer',
  params: z.object({ thingId: z.string() }),
  input: z.object({ include: z.string().optional() }),
  output: z.object({ id: z.string() }),
  summary: 'test',
});

const createThing = endpoint({
  method: 'POST',
  path: '/v1/things',
  audience: 'customer',
  input: z.object({ name: z.string() }),
  output: z.object({ id: z.string() }),
  summary: 'test',
});

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('api client', () => {
  it('builds GET urls with params and query, and sends the token', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { id: '1' }));
    const client = createApiClient({
      baseUrl: 'https://x.test/api/',
      getAccessToken: () => 'tok',
      fetch: fetchMock,
    });
    await expect(
      client.call(getThing, { params: { thingId: '1' }, input: { include: 'a' } }),
    ).resolves.toEqual({ id: '1' });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://x.test/api/v1/things/1?include=a');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

  it('sends JSON bodies for writes', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(201, { id: '2' }));
    const client = createApiClient({ baseUrl: 'https://x.test/api', fetch: fetchMock });
    await client.call(createThing, { input: { name: 'Shazia' } });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.body).toBe('{"name":"Shazia"}');
  });

  it('sends the idempotency key as a header', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { id: '3' }));
    const client = createApiClient({ baseUrl: 'https://x.test/api', fetch: fetchMock });
    await client.call(createThing, { input: { name: 'Shazia' }, idempotencyKey: 'k-1' });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>)['Idempotency-Key']).toBe('k-1');
  });

  it('turns error bodies into ApiError', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(412, {
        error: { code: 'precondition_failed', reason: 'fee.not_due', message: 'Not due yet' },
      }),
    );
    const client = createApiClient({ baseUrl: 'https://x.test/api', fetch: fetchMock });
    const error = await client.call(createThing, { input: { name: 'x' } }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 412,
      code: 'precondition_failed',
      reason: 'fee.not_due',
    });
  });

  it('times out slow requests as network.timeout', async () => {
    const fetchMock = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const client = createApiClient({
      baseUrl: 'https://x.test/api',
      fetch: fetchMock,
      timeoutMs: 20,
    });
    await expect(client.call(getThing, { params: { thingId: '1' } })).rejects.toMatchObject({
      code: 'network',
      reason: 'network.timeout',
    });
  });

  it('marks a failed fetch as network.offline', async () => {
    const client = createApiClient({
      baseUrl: 'https://x.test/api',
      fetch: vi.fn(async () => {
        throw new TypeError('Network request failed');
      }),
    });
    await expect(client.call(getThing, { params: { thingId: '1' } })).rejects.toMatchObject({
      code: 'network',
      reason: 'network.offline',
    });
  });

  it('refreshes an expired token once and retries', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(401, {
          error: { code: 'unauthorized', message: 'expired', reason: 'auth.invalid_token' },
        }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { id: '1' }));
    const refresh = vi.fn(async () => 'fresh');
    const client = createApiClient({
      baseUrl: 'https://x.test/api',
      getAccessToken: () => 'stale',
      refreshAccessToken: refresh,
      fetch: fetchMock,
    });
    await expect(client.call(getThing, { params: { thingId: '1' } })).resolves.toEqual({ id: '1' });
    expect(refresh).toHaveBeenCalledTimes(1);
    const second = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect((second[1].headers as Record<string, string>).Authorization).toBe('Bearer fresh');
  });

  it('gives up when the refresh fails (signed out)', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(401, {
        error: { code: 'unauthorized', message: 'expired', reason: 'auth.invalid_token' },
      }),
    );
    const client = createApiClient({
      baseUrl: 'https://x.test/api',
      getAccessToken: () => 'stale',
      refreshAccessToken: async () => null,
      fetch: fetchMock,
    });
    const error = await client
      .call(getThing, { params: { thingId: '1' } })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 401, reason: 'auth.invalid_token' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
