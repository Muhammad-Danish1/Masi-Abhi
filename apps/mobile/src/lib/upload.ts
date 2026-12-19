import { identity } from '@masi/contracts';
import { ApiError } from '@masi/api-client';
import type { UploadPurpose } from '@masi/core';
import * as ImagePicker from 'expo-image-picker';
import { api, reachableUrl } from './api';

export type PickResult =
  | { kind: 'picked'; uri: string; mimeType: string; size: number }
  | { kind: 'cancelled' }
  | { kind: 'denied' };

/** Gallery (or camera) photo, square-cropped and compressed; asks permission first. */
export async function pickPhoto(source: 'library' | 'camera' = 'library'): Promise<PickResult> {
  const permission =
    source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) return { kind: 'denied' };
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.7,
  };
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  const asset = result.canceled ? undefined : result.assets[0];
  if (!asset) return { kind: 'cancelled' };
  return {
    kind: 'picked',
    uri: asset.uri,
    mimeType: asset.mimeType ?? 'image/jpeg',
    size: asset.fileSize ?? 0,
  };
}

/**
 * Direct upload: ask the API for a signed URL, PUT the bytes there, and
 * return the storage path to send with the next call.
 */
export async function uploadFile(
  purpose: UploadPurpose,
  file: { uri: string; mimeType: string; size: number },
): Promise<string> {
  const body = await (await fetch(file.uri)).blob();
  const ticket = await api.call(identity.createUpload, {
    input: { purpose, contentType: file.mimeType, sizeBytes: file.size || body.size || 1 },
  });
  let response: Response;
  try {
    response = await fetch(reachableUrl(ticket.uploadUrl), {
      method: 'PUT',
      headers: { 'Content-Type': file.mimeType },
      body,
    });
  } catch {
    throw new ApiError(0, 'network', 'Upload failed', 'network.offline');
  }
  if (!response.ok)
    throw new ApiError(response.status, 'internal', 'Upload failed', 'upload.missing');
  return ticket.path;
}
