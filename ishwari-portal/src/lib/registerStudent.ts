// src/lib/registerStudent.ts
// Supabase version of the Firebase registration flow used by StudentRegister.tsx.
// Call it from PortalContext's registerStudent(...) in place of the Firebase code.
import { supabase, DOCS_BUCKET } from './supabase';

export interface RegistrationInput {
  name: string; dob: string; gender: string; occupation: string; mobile: string;
  email: string; address: string; education: string;
  priorYoga: string; priorYogaDetail: string; examLanguage: string;
  medical: string; medicalDetail: string; purpose: string;
  agreedAt: string; registeredAt: string;
  age?: number | null; // ignored: age is derived from dob, not stored
}

// Same shape the app used with Firestore, so the rest of the UI keeps working.
export interface StudentRecord {
  id: string; uid: string;
  name: string; dob: string | null; age: number | null; gender: string; occupation: string;
  mobile: string; email: string; address: string; education: string;
  priorYoga: string; priorYogaDetail: string; examLanguage: string;
  medical: string; medicalDetail: string; purpose: string;
  agreedAt: string; registeredAt: string;
  photoPath: string | null; aadhaarPath: string | null;
}

export interface RegisterOutcome {
  ok: boolean;
  error?: string;
  student?: StudentRecord;
}

const fail = (error: string): RegisterOutcome => ({ ok: false, error });

// Phone photos are several MB, so shrink them before upload (the bucket limit is 2 MB).
async function resizeImage(file: File, maxSide: number, quality: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image processing is not available in this browser.');
  ctx.fillStyle = '#fff'; // PNGs with transparency would otherwise turn black as JPEG
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Could not process the image.'))),
      'image/jpeg',
      quality
    )
  );
}

export async function registerStudent(
  input: RegistrationInput,
  password: string,
  files: { photo: File; aadhaar: File }
): Promise<RegisterOutcome> {
  try {
    const email = input.email.trim().toLowerCase();

    // 1. Account: a brand-new signup, or an existing (migrated) account whose
    //    student record was lost, which can re-register with its old password.
    let uid: string;
    const signUp = await supabase.auth.signUp({ email, password });
    if (signUp.error) {
      const exists =
        signUp.error.code === 'user_already_exists' || /already/i.test(signUp.error.message);
      if (!exists) return fail(signUp.error.message);
      const signIn = await supabase.auth.signInWithPassword({ email, password });
      if (signIn.error || !signIn.data.user) {
        return fail('An account with this email already exists. Please log in, or use "Forgot password" to reset it.');
      }
      uid = signIn.data.user.id;
    } else {
      if (!signUp.data.session || !signUp.data.user) {
        // "Confirm email" is switched on in Supabase, so there is no session yet.
        console.error('Supabase "Confirm email" is on: turn it off (Authentication > Sign In / Providers > Email) or add an email-confirmation step.');
        return fail('Registration is not available right now. Please contact the Institute.');
      }
      uid = signUp.data.user.id;
    }

    // 2. Is there already a completed student record for this account?
    const { data: existing, error: lookupError } = await supabase
      .from('students')
      .select('id, name')
      .eq('user_id', uid)
      .maybeSingle();
    if (lookupError) return fail(lookupError.message);
    if (existing?.name) return fail('You are already registered. Please log in.');

    // 3. Resize and upload to the private bucket, inside this user's own folder.
    const [photoBlob, aadhaarBlob] = await Promise.all([
      resizeImage(files.photo, 600, 0.85),
      resizeImage(files.aadhaar, 1600, 0.8),
    ]);
    const photoPath = `${uid}/photo.jpg`;
    const aadhaarPath = `${uid}/aadhaar.jpg`;
    for (const [path, blob] of [[photoPath, photoBlob], [aadhaarPath, aadhaarBlob]] as const) {
      const { error } = await supabase.storage
        .from(DOCS_BUCKET)
        .upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
      if (error) return fail(`Upload failed: ${error.message}`);
    }

    // 4. Student row. The ID (STU0001...) comes from a database sequence, not a counter in the browser.
    const row = {
      user_id: uid,
      name: input.name.trim(),
      dob: input.dob || null,
      gender: input.gender,
      occupation: input.occupation,
      mobile: input.mobile,
      email,
      address: input.address,
      education: input.education,
      prior_yoga: input.priorYoga,
      prior_yoga_detail: input.priorYogaDetail || null,
      exam_language: input.examLanguage,
      medical: input.medical,
      medical_detail: input.medicalDetail || null,
      purpose: input.purpose,
      agreed_at: input.agreedAt,
      registered_at: input.registeredAt,
      photo_path: photoPath,
      aadhaar_path: aadhaarPath,
    };
    const query = existing
      ? supabase.from('students').update(row).eq('user_id', uid)
      : supabase.from('students').insert(row);
    const { data, error } = await query.select().single();
    if (error || !data) return fail(error?.message || 'Could not save your registration.');

    return {
      ok: true,
      student: {
        id: data.id, uid,
        name: data.name, dob: data.dob, age: null, gender: data.gender, occupation: data.occupation,
        mobile: data.mobile, email: data.email, address: data.address, education: data.education,
        priorYoga: data.prior_yoga, priorYogaDetail: data.prior_yoga_detail ?? '',
        examLanguage: data.exam_language,
        medical: data.medical, medicalDetail: data.medical_detail ?? '', purpose: data.purpose,
        agreedAt: data.agreed_at, registeredAt: data.registered_at,
        photoPath: data.photo_path, aadhaarPath: data.aadhaar_path,
      },
    };
  } catch (e) {
    console.error(e);
    return fail(e instanceof Error ? e.message : 'Registration could not be completed.');
  }
}
