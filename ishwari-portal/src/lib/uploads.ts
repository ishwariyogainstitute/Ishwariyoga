import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from './firebase';

// The free (Spark) Firebase plan has no Cloud Storage, so a student's photo and
// Aadhaar copy are shrunk in the browser and stored as small JPEG data in
// Firestore: one document per student per kind. Those documents are protected
// by Firestore security rules (see firestore.rules): only the student and the
// administrators can read them.

const PHOTO_COLLECTION = 'student_photos';
const AADHAAR_COLLECTION = 'student_aadhaar';

// Files picked from the phone/computer can be large; they are compressed
// before saving, so the limits here are generous.
const PICK_MAX_BYTES = 15 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// A Firestore document must stay under 1 MiB. Keep each saved image well below.
const PHOTO_TARGET_CHARS = 120_000; // about 90 KB image
const AADHAAR_TARGET_CHARS = 600_000; // about 450 KB image

/** Returns an error message, or null if the photo is acceptable. */
export function validatePhoto(file: File): string | null {
  if (!IMAGE_TYPES.includes(file.type)) return 'Profile picture must be a JPG, PNG or WebP image.';
  if (file.size > PICK_MAX_BYTES) return 'Profile picture is too large. Please choose a smaller image.';
  return null;
}

/** Returns an error message, or null if the Aadhaar copy is acceptable. */
export function validateAadhaar(file: File): string | null {
  if (!IMAGE_TYPES.includes(file.type)) {
    return 'Aadhaar card must be a JPG, PNG or WebP image (a clear photo or scan of the card). PDFs are not supported.';
  }
  if (file.size > PICK_MAX_BYTES) return 'Aadhaar image is too large. Please choose a smaller image.';
  return null;
}

async function loadBitmap(file: File): Promise<{ source: CanvasImageSource; width: number; height: number }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bmp, width: bmp.width, height: bmp.height };
    } catch {
      /* fall through to <img> decoding */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the image'));
      el.src = url;
    });
    return { source: img, width: img.naturalWidth, height: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Shrinks an image to a JPEG data URL no longer than targetChars. */
async function compressImage(file: File, startMaxSide: number, targetChars: number): Promise<string> {
  const { source, width, height } = await loadBitmap(file);
  let maxSide = startMaxSide;
  for (let attempt = 0; attempt < 8; attempt++) {
    const scale = Math.min(1, maxSide / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image processing is not available in this browser');
    ctx.fillStyle = '#ffffff'; // PNGs with transparency become white, not black
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(source, 0, 0, w, h);
    for (const quality of [0.85, 0.75, 0.65, 0.55]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= targetChars) return dataUrl;
    }
    maxSide = Math.round(maxSide * 0.8);
  }
  throw new Error('Image could not be made small enough');
}

/** Compresses and saves a student's photo or Aadhaar copy in Firestore.
 *  Returns a reference string (kept on the student record) that
 *  getStudentFileUrl() can later turn back into an image. */
export async function uploadStudentFile(uid: string, kind: 'photo' | 'aadhaar', file: File): Promise<string> {
  const isPhoto = kind === 'photo';
  const data = await compressImage(file, isPhoto ? 480 : 1600, isPhoto ? PHOTO_TARGET_CHARS : AADHAAR_TARGET_CHARS);
  const collectionName = isPhoto ? PHOTO_COLLECTION : AADHAAR_COLLECTION;
  await setDoc(doc(db, collectionName, uid), { data, updatedAt: new Date().toISOString() });
  // The "#version" suffix changes whenever a photo is replaced, so the screen
  // knows to reload it. getStudentFileUrl ignores the suffix.
  return `${collectionName}/${uid}#${Date.now()}`;
}

/** Turns a stored reference into an image data URL. Name kept for compatibility. */
export async function getStudentFileUrl(path: string): Promise<string> {
  const clean = path.split('#')[0];
  const [collectionName, uid] = clean.split('/');
  const snap = await getDoc(doc(db, collectionName, uid));
  const data = snap.exists() ? (snap.data().data as string | undefined) : undefined;
  if (!data) throw new Error('File not found');
  return data;
}
