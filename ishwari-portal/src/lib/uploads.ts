import { supabase } from './supabase';

// A student's photo and Aadhaar copy are shrunk in the browser and stored as small
// JPEG files in the PRIVATE 'documents' bucket, inside the student's own folder:
//   <user uuid>/photo.jpg   and   <user uuid>/aadhaar.jpg
// Row Level Security (see 01_schema.sql) lets only that student and the
// administrators read them. Pages show them through short-lived signed links.

const BUCKET = 'documents';

// Files picked from the phone/computer can be large; they are compressed
// before saving, so the limits here are generous.
const PICK_MAX_BYTES = 15 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// Size each saved image is shrunk to (the bucket limit is 2 MB).
const PHOTO_TARGET_BYTES = 250_000;
const AADHAAR_TARGET_BYTES = 1_000_000;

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

const toBlob = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));

/** Shrinks an image to a JPEG no larger than targetBytes. */
async function compressImage(file: File, startMaxSide: number, targetBytes: number): Promise<Blob> {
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
      const blob = await toBlob(canvas, quality);
      if (blob && blob.size <= targetBytes) return blob;
    }
    maxSide = Math.round(maxSide * 0.8);
  }
  throw new Error('Image could not be made small enough');
}

/** Compresses and uploads a student's photo or Aadhaar copy.
 *  `uid` is the student's login ID (student.uid). Returns a reference string that
 *  getStudentFileUrl() can turn back into an image. The "#version" suffix changes
 *  whenever a file is replaced so the screen reloads it; only the part before
 *  the "#" is the real storage path (and is what is saved in the database). */
export async function uploadStudentFile(uid: string, kind: 'photo' | 'aadhaar', file: File): Promise<string> {
  const isPhoto = kind === 'photo';
  const blob = await compressImage(file, isPhoto ? 600 : 1600, isPhoto ? PHOTO_TARGET_BYTES : AADHAAR_TARGET_BYTES);
  const path = `${uid}/${kind}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
  if (error) throw error;
  return `${path}#${Date.now()}`;
}

/** Turns a stored reference into a temporary (1 hour) image link.
 *  Name kept for compatibility with the pages. */
export async function getStudentFileUrl(path: string): Promise<string> {
  const clean = path.split('#')[0];
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(clean, 3600);
  if (error || !data) throw new Error('File not found');
  return data.signedUrl;
}
