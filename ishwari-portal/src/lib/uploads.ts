import { ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from './firebase';

export const PHOTO_MAX_BYTES = 3 * 1024 * 1024; // 3 MB
export const AADHAAR_MAX_BYTES = 5 * 1024 * 1024; // 5 MB

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const AADHAAR_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

/** Returns an error message, or null if the photo is acceptable. */
export function validatePhoto(file: File): string | null {
  if (!PHOTO_TYPES.includes(file.type)) return 'Profile picture must be a JPG, PNG or WebP image.';
  if (file.size > PHOTO_MAX_BYTES) return 'Profile picture must be smaller than 3 MB.';
  return null;
}

/** Returns an error message, or null if the Aadhaar copy is acceptable. */
export function validateAadhaar(file: File): string | null {
  if (!AADHAAR_TYPES.includes(file.type)) return 'Aadhaar card must be a JPG, PNG, WebP image or a PDF.';
  if (file.size > AADHAAR_MAX_BYTES) return 'Aadhaar card file must be smaller than 5 MB.';
  return null;
}

function extOf(file: File): string {
  if (file.type === 'application/pdf') return 'pdf';
  if (file.type === 'image/png') return 'png';
  if (file.type === 'image/webp') return 'webp';
  return 'jpg';
}

/** Uploads under students/<uid>/ and returns the Storage PATH (not a URL).
 *  We store paths, not download URLs, so that a link to a sensitive document
 *  (Aadhaar) is never sitting in the shared student records. */
export async function uploadStudentFile(uid: string, kind: 'photo' | 'aadhaar', file: File): Promise<string> {
  const path = `students/${uid}/${kind}-${Date.now()}.${extOf(file)}`;
  await uploadBytes(storageRef(storage, path), file, { contentType: file.type });
  return path;
}

/** Resolves a stored path to a short-lived-usable download URL on demand. */
export function getStudentFileUrl(path: string): Promise<string> {
  return getDownloadURL(storageRef(storage, path));
}
