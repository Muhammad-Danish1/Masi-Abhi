import { randomUUID } from 'node:crypto';
import type { UploadPurpose, UserRole } from '@masi/core';
import type { AppContext } from '../context';
import { badRequest, forbidden, precondition } from '../http/errors';
import type { Principal } from '../http/principal';
import type { StorageBucket } from '../providers/types';

interface UploadRule {
  bucket: StorageBucket;
  maxBytes: number;
  types: readonly string[];
  roles?: readonly (UserRole | null)[];
}

const IMAGE = ['image/jpeg', 'image/png', 'image/webp', 'image/heic'] as const;
const AUDIO = [
  'audio/mp4',
  'audio/m4a',
  'audio/aac',
  'audio/mpeg',
  'audio/webm',
  'audio/ogg',
] as const;
const MB = 1024 * 1024;

/** What may be uploaded, where it is stored and how big it may be. */
export const UPLOAD_RULES: Record<UploadPurpose, UploadRule> = {
  cnic_front: { bucket: 'identity', maxBytes: 8 * MB, types: IMAGE },
  cnic_back: { bucket: 'identity', maxBytes: 8 * MB, types: IMAGE },
  selfie: { bucket: 'identity', maxBytes: 8 * MB, types: IMAGE },
  checkin_selfie: { bucket: 'media', maxBytes: 5 * MB, types: IMAGE, roles: ['worker'] },
  police_certificate: {
    bucket: 'identity',
    maxBytes: 10 * MB,
    types: [...IMAGE, 'application/pdf'],
  },
  guarantor_cnic_front: { bucket: 'identity', maxBytes: 8 * MB, types: IMAGE },
  guarantor_cnic_back: { bucket: 'identity', maxBytes: 8 * MB, types: IMAGE },
  profile_photo: { bucket: 'media', maxBytes: 5 * MB, types: IMAGE },
  intro_audio: { bucket: 'media', maxBytes: 5 * MB, types: AUDIO, roles: ['worker'] },
  voice_note: { bucket: 'media', maxBytes: 5 * MB, types: AUDIO },
  ticket_photo: { bucket: 'media', maxBytes: 8 * MB, types: IMAGE },
  content_image: { bucket: 'public', maxBytes: 5 * MB, types: IMAGE, roles: ['staff'] },
  content_media: {
    bucket: 'public',
    maxBytes: 200 * MB,
    types: [...AUDIO, 'video/mp4'],
    roles: ['staff'],
  },
};

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'application/pdf': 'pdf',
  'audio/mp4': 'm4a',
  'audio/m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/mpeg': 'mp3',
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'video/mp4': 'mp4',
};

export async function createUploadTicket(
  ctx: AppContext,
  principal: Principal,
  input: { purpose: UploadPurpose; contentType: string; sizeBytes: number },
) {
  const rule = UPLOAD_RULES[input.purpose];
  if (rule.roles && !rule.roles.includes(principal.role)) {
    throw forbidden('upload.purpose_not_allowed', 'This upload is not available for your account');
  }
  if (!rule.types.includes(input.contentType)) {
    throw badRequest('upload.unsupported_type', `Unsupported file type ${input.contentType}`);
  }
  if (input.sizeBytes > rule.maxBytes) {
    throw badRequest('upload.too_large', `File is larger than ${rule.maxBytes / MB} MB`);
  }
  const path =
    rule.bucket === 'public'
      ? `content/${randomUUID()}.${EXTENSIONS[input.contentType]}`
      : `${principal.userId}/${input.purpose}/${randomUUID()}.${EXTENSIONS[input.contentType]}`;
  const { uploadUrl, expiresAt } = await ctx.providers.storage.createUploadUrl(
    rule.bucket,
    path,
    input.contentType,
  );
  return { bucket: rule.bucket, path, uploadUrl, expiresAt: expiresAt.toISOString() };
}

/**
 * Checks that a path the app sent back is the caller's own, finished upload
 * for one of the expected purposes. Returns the bucket it lives in.
 */
export async function assertOwnUpload(
  ctx: AppContext,
  ownerId: string,
  path: string,
  purposes: readonly UploadPurpose[],
): Promise<StorageBucket> {
  const [owner, purpose] = path.split('/');
  if (owner !== ownerId || !purposes.includes(purpose as UploadPurpose) || path.includes('..')) {
    throw badRequest('upload.invalid_path', 'This file does not belong to this request');
  }
  const { bucket } = UPLOAD_RULES[purpose as UploadPurpose];
  if (!(await ctx.providers.storage.exists(bucket, path))) {
    throw precondition('upload.missing', 'The file has not finished uploading');
  }
  return bucket;
}

/** Bucket of a stored private path (`{userId}/{purpose}/…`). */
export function bucketOf(path: string): StorageBucket {
  if (path.startsWith('content/')) return 'public';
  // Generated documents (agreements, statements) live in their own bucket.
  if (path.startsWith('agreements/') || path.startsWith('statements/')) return 'documents';
  const purpose = path.split('/')[1] as UploadPurpose;
  return UPLOAD_RULES[purpose]?.bucket ?? 'media';
}

/** Short-lived download URL for a stored path, or null. */
export async function signedUrl(ctx: AppContext, path: string | null, ttlSeconds = 3600) {
  if (!path) return null;
  return ctx.providers.storage.createDownloadUrl(bucketOf(path), path, ttlSeconds);
}
