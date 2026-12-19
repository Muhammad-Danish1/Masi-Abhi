import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, normalize, sep } from 'node:path';
import type { Clock } from '@masi/core';
import type { Storage, StorageBucket } from '../providers/types';

const BUCKETS: readonly StorageBucket[] = ['identity', 'media', 'documents', 'public'];

/**
 * Local stand-in for Supabase Storage: objects live on disk under `root`
 * (apps/web/.data/storage) and signed URLs point at `/api/dev/storage/…`, so
 * the app can really upload a CNIC photo and the admin can really view it.
 */
export interface DiskStorage extends Storage {
  /** Absolute file path for an object, or null when the bucket/path is invalid. */
  fileFor(bucket: string, path: string): string | null;
  /** Checks a signed URL's token. */
  verify(
    bucket: string,
    path: string,
    expires: string | undefined,
    token: string | undefined,
  ): boolean;
  read(bucket: string, path: string): Promise<{ body: Buffer; contentType: string } | null>;
}

export function createDiskStorage(options: {
  root: string;
  /** Origin the app reaches the API on, e.g. http://localhost:3000. */
  origin: string;
  secret: string;
  clock: Clock;
}): DiskStorage {
  const { root, origin, secret, clock } = options;

  const sign = (bucket: string, path: string, expires: number) =>
    createHmac('sha256', secret).update(`${bucket}/${path}:${expires}`).digest('base64url');

  const url = (bucket: string, path: string, ttlSeconds: number) => {
    const expires = Math.floor(clock.now().getTime() / 1000) + ttlSeconds;
    const encoded = path.split('/').map(encodeURIComponent).join('/');
    return {
      url: `${origin.replace(/\/$/, '')}/api/dev/storage/${bucket}/${encoded}?expires=${expires}&token=${sign(bucket, path, expires)}`,
      expiresAt: new Date(expires * 1000),
    };
  };

  function fileFor(bucket: string, path: string): string | null {
    if (!BUCKETS.includes(bucket as StorageBucket)) return null;
    const base = join(root, bucket);
    const file = normalize(join(base, path));
    return file.startsWith(base + sep) ? file : null;
  }

  async function read(bucket: string, path: string) {
    const file = fileFor(bucket, path);
    if (!file) return null;
    try {
      // Local uploads and their metadata only exist at runtime. Keep them out of the build.
      const [body, meta] = await Promise.all([
        readFile(/* turbopackIgnore: true */ file),
        readFile(/* turbopackIgnore: true */ `${file}.meta.json`, 'utf8').catch(() => '{}'),
      ]);
      const contentType =
        (JSON.parse(meta) as { contentType?: string }).contentType ?? 'application/octet-stream';
      return { body, contentType };
    } catch {
      return null;
    }
  }

  async function put(bucket: StorageBucket, path: string, body: Uint8Array, contentType: string) {
    const file = fileFor(bucket, path);
    if (!file) throw new Error(`Invalid storage path ${bucket}/${path}`);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, body);
    await writeFile(`${file}.meta.json`, JSON.stringify({ contentType, size: body.byteLength }));
  }

  return {
    async createUploadUrl(bucket, path) {
      const signed = url(bucket, path, 10 * 60);
      return { uploadUrl: signed.url, expiresAt: signed.expiresAt };
    },
    async createDownloadUrl(bucket, path, ttlSeconds) {
      return url(bucket, path, ttlSeconds).url;
    },
    async exists(bucket, path) {
      const file = fileFor(bucket, path);
      if (!file) return false;
      return stat(/* turbopackIgnore: true */ file).then(
        (s) => s.isFile(),
        () => false,
      );
    },
    put,
    fileFor,
    read,
    verify(bucket, path, expires, token) {
      if (!expires || !token || !/^\d+$/.test(expires)) return false;
      if (Number(expires) * 1000 < clock.now().getTime()) return false;
      const expected = Buffer.from(sign(bucket, path, Number(expires)));
      const given = Buffer.from(token);
      return expected.length === given.length && timingSafeEqual(expected, given);
    },
  };
}
