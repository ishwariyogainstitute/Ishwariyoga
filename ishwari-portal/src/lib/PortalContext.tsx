import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import type { PortalData, Student, FlashMessage, ProfileChanges, EmailSettings } from '../types';
import { calcAge } from './utils';
import { emptyPortalData } from '../types';
import { uploadStudentFile, validatePhoto, validateAadhaar } from './uploads';

type Role = 'admin' | 'student' | null;

interface PortalContextValue {
  data: PortalData;
  loading: boolean;
  role: Role;
  currentStudent: Student | null;
  message: FlashMessage;
  flash: (type: 'ok' | 'err', text: string) => void;
  clearMessage: () => void;
  /** Replace one collection's array locally and save it. Only the rows that
   *  actually changed are written (new, edited or removed), so two people saving
   *  at the same time can no longer overwrite each other's records. */
  setCollection: <K extends keyof PortalData>(key: K, value: PortalData[K]) => Promise<void>;
  /** Re-reads everything the signed-in user may see. */
  reload: () => Promise<void>;
  loginAdmin: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  loginStudent: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  registerStudent: (
    student: Omit<Student, 'id' | 'uid' | 'photoPath' | 'aadhaarPath'>,
    password: string,
    files: { photo: File; aadhaar: File }
  ) => Promise<{ ok: boolean; error?: string; student?: Student }>;
  /** Lets a logged-in student add or replace their own profile picture. */
  updateMyPhoto: (file: File) => Promise<{ ok: boolean; error?: string }>;
  /** Lets a logged-in student replace their own Aadhaar card copy. */
  updateMyAadhaar: (file: File) => Promise<{ ok: boolean; error?: string }>;
  /** Lets a logged-in student save changes to their own profile details. */
  updateMyProfile: (changes: ProfileChanges) => Promise<{ ok: boolean; error?: string }>;
  resetPassword: (email: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
}

const PortalContext = createContext<PortalContextValue | null>(null);

const DATA_KEYS = ['courses', 'students', 'enrollments', 'results', 'certificates', 'payments', 'settings'] as const;
const CERT_BUCKET = 'certificates';

/* ------------------------------------------------------------------ */
/* Mapping between the app's camelCase objects and database columns    */
/* ------------------------------------------------------------------ */
interface TableCfg {
  table: string;
  cols: string[]; // app field names that are stored
  rename?: Record<string, string>; // app field -> column, where it is not just snake_case
  nullable?: string[]; // '' is saved as NULL (date, timestamp and file-path columns)
  keepNull?: string[]; // NULL stays null when read (everything else becomes '')
  numeric?: string[];
  serverId?: boolean; // new rows get their ID from the database
}

type TableKey = 'courses' | 'students' | 'enrollments' | 'payments' | 'results' | 'certificates';

const TABLES: Record<TableKey, TableCfg> = {
  courses: {
    table: 'courses',
    cols: ['id', 'name', 'description', 'category', 'fee', 'startDate', 'endDate'],
    nullable: ['startDate', 'endDate'],
    numeric: ['fee'],
  },
  students: {
    table: 'students',
    cols: [
      'id', 'uid', 'name', 'dob', 'gender', 'occupation', 'mobile', 'email', 'address', 'education',
      'priorYoga', 'priorYogaDetail', 'examLanguage', 'medical', 'medicalDetail', 'purpose', 'interestedCourses',
      'agreedAt', 'registeredAt', 'photoPath', 'aadhaarPath',
    ],
    rename: { uid: 'user_id' },
    nullable: ['dob', 'agreedAt', 'registeredAt', 'photoPath', 'aadhaarPath'],
    serverId: true,
  },
  enrollments: {
    table: 'enrollments',
    cols: ['id', 'studentId', 'courseId', 'enrolledAt', 'fee', 'status', 'statusUpdatedAt', 'paymentNote'],
    nullable: ['enrolledAt', 'statusUpdatedAt'],
    keepNull: ['statusUpdatedAt'],
    numeric: ['fee'],
    serverId: true,
  },
  payments: {
    table: 'payments',
    cols: [
      'id', 'enrollmentId', 'studentId', 'amount', 'reference', 'details', 'submittedAt',
      'proofPath', 'adminComment', 'commentUpdatedAt',
    ],
    nullable: ['submittedAt', 'proofPath', 'commentUpdatedAt'],
    keepNull: ['commentUpdatedAt'],
    numeric: ['amount'],
    serverId: true,
  },
  results: {
    table: 'results',
    cols: ['id', 'enrollmentId', 'level', 'score', 'grade', 'pass', 'certificateId', 'publishedAt'],
    nullable: ['publishedAt'],
  },
  certificates: {
    table: 'certificates',
    cols: ['id', 'enrollmentId', 'courseId', 'certType', 'level', 'fileName', 'storagePath', 'uploadedAt'],
    nullable: ['uploadedAt'],
  },
};

const snake = (s: string) => s.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
const dbCol = (cfg: TableCfg, k: string) => cfg.rename?.[k] ?? snake(k);

/** App object -> database row. Fields that are not present are left out. */
function toRow(cfg: TableCfg, obj: Record<string, any>): Record<string, any> {
  const row: Record<string, any> = {};
  for (const k of cfg.cols) {
    let v = obj[k];
    if (v === undefined) continue;
    if (v === '' && cfg.nullable?.includes(k)) v = null;
    row[dbCol(cfg, k)] = v;
  }
  return row;
}

/** Database row -> app object (NULL becomes '' so the pages keep working). */
function fromRow(cfg: TableCfg, row: Record<string, any>): Record<string, any> {
  const obj: Record<string, any> = {};
  for (const k of cfg.cols) {
    let v = row[dbCol(cfg, k)];
    if (v === null || v === undefined) {
      v = cfg.keepNull?.includes(k) ? null : cfg.numeric?.includes(k) ? 0 : '';
    } else if (cfg.numeric?.includes(k)) {
      v = Number(v);
    }
    obj[k] = v;
  }
  return obj;
}

const toStudent = (row: Record<string, any>): Student => {
  const o = fromRow(TABLES.students, row);
  return { ...o, age: calcAge(o.dob) } as Student;
};

/** Writes only what changed between `before` and `after`. Returns a map of
 *  temporary IDs -> real IDs for rows whose ID the database assigned. */
async function saveDiff(key: TableKey, before: any[], after: any[]): Promise<Map<string, string>> {
  const cfg = TABLES[key];
  const sig = (r: any) => JSON.stringify(toRow(cfg, r));
  const beforeSig = new Map(before.map((r) => [r.id, sig(r)]));
  const afterIds = new Set(after.map((r) => r.id));
  const idMap = new Map<string, string>();

  const created = after.filter((r) => !beforeSig.has(r.id));
  const edited = after.filter((r) => beforeSig.has(r.id) && beforeSig.get(r.id) !== sig(r));
  const removed = before.filter((r) => !afterIds.has(r.id)).map((r) => r.id);

  if (created.length) {
    if (cfg.serverId) {
      // Let the database pick the ID so it can never clash with a row this user cannot see.
      const payload = created.map((r) => {
        const row = toRow(cfg, r);
        delete row.id;
        return row;
      });
      const { data, error } = await supabase.from(cfg.table).insert(payload).select();
      if (error) throw error;
      (data || []).forEach((row: any, i: number) => idMap.set(created[i].id, row.id));
    } else {
      const { error } = await supabase.from(cfg.table).upsert(created.map((r) => toRow(cfg, r)), { onConflict: 'id' });
      if (error) throw error;
    }
  }
  if (edited.length) {
    const { error } = await supabase.from(cfg.table).upsert(edited.map((r) => toRow(cfg, r)), { onConflict: 'id' });
    if (error) throw error;
  }
  if (removed.length) {
    const { error } = await supabase.from(cfg.table).delete().in('id', removed);
    if (error) throw error;
  }
  return idMap;
}

/** Certificate files are in a private bucket: attach a temporary link to each. */
async function withSignedUrls(list: any[]): Promise<any[]> {
  const paths = list.map((c) => c.storagePath).filter(Boolean);
  if (!paths.length) return list;
  const { data } = await supabase.storage.from(CERT_BUCKET).createSignedUrls(paths, 6 * 3600);
  const byPath = new Map((data || []).map((d) => [d.path, d.signedUrl]));
  return list.map((c) => ({ ...c, url: byPath.get(c.storagePath) || '' }));
}

/* ------------------------------------------------------------------ */

export function PortalProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<PortalData>(emptyPortalData);
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<Role>(null);
  const [currentStudent, setCurrentStudent] = useState<Student | null>(null);
  const [message, setMessage] = useState<FlashMessage>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const currentStudentRef = useRef<Student | null>(null);
  currentStudentRef.current = currentStudent;
  const flashTimer = useRef<number | undefined>(undefined);

  // Which collections were read successfully by the latest load. A collection
  // that was NOT read (for example because the visitor was not signed in yet)
  // is never saved, so an empty in-memory copy can never be treated as real data.
  const loadedKeys = useRef<Set<string>>(new Set());
  // Only the most recently started load may update state.
  const loadSeq = useRef(0);

  const flash = useCallback((type: 'ok' | 'err', text: string) => {
    setMessage({ type, text });
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setMessage(null), 4000);
  }, []);

  const clearMessage = useCallback(() => setMessage(null), []);

  const loadAll = useCallback(async () => {
    const seq = ++loadSeq.current;
    const next: PortalData = { ...emptyPortalData };
    const ok = new Set<string>();
    let connectionProblem = false;
    for (const key of DATA_KEYS) {
      try {
        if (key === 'settings') {
          const { data: row, error } = await supabase.from('settings').select('*').eq('id', 1).maybeSingle();
          if (error) throw error;
          if (row) {
            next.settings = {
              serviceId: row.service_id ?? '',
              templateId: row.template_id ?? '',
              publicKey: row.public_key ?? '',
            };
          }
        } else {
          const cfg = TABLES[key];
          const { data: rows, error } = await supabase.from(cfg.table).select('*').order('id');
          if (error) throw error;
          let list: any[] = (rows || []).map((r: any) => (key === 'students' ? toStudent(r) : fromRow(cfg, r)));
          if (key === 'certificates') list = await withSignedUrls(list);
          (next as any)[key] = list;
        }
        ok.add(key);
      } catch (e: any) {
        console.error('Load error for', key, e);
        // Protected data is expected to be refused before sign-in (42501 = permission
        // denied); only a real connection problem should show the "could not connect" message.
        if (!e || e.code !== '42501') connectionProblem = true;
      }
    }
    if (seq === loadSeq.current) {
      loadedKeys.current = ok;
      setData(next);
    }
    if (connectionProblem) {
      flash('err', 'Could not connect to the database. Check your internet connection and reload.');
    }
    return next;
  }, [flash]);

  const reload = useCallback(async () => {
    await loadAll();
  }, [loadAll]);

  const setCollection = useCallback(
    async <K extends keyof PortalData>(key: K, value: PortalData[K]) => {
      if (!loadedKeys.current.has(key as string)) {
        console.error('Refusing to save', key, 'because it has not been loaded.');
        flash('err', 'This information has not finished loading, so your change was not saved. Please reload the page and try again.');
        return;
      }
      const before = (dataRef.current as any)[key];
      setData((prev) => ({ ...prev, [key]: value }));
      try {
        if (key === 'settings') {
          const s = value as unknown as EmailSettings;
          const { error } = await supabase
            .from('settings')
            .upsert({ id: 1, service_id: s.serviceId, template_id: s.templateId, public_key: s.publicKey }, { onConflict: 'id' });
          if (error) throw error;
          return;
        }
        const idMap = await saveDiff(key as unknown as TableKey, Array.isArray(before) ? before : [], value as any[]);
        if (idMap.size) {
          setData((prev) => ({
            ...prev,
            [key]: (prev as any)[key].map((r: any) => (idMap.has(r.id) ? { ...r, id: idMap.get(r.id) } : r)),
          }));
        }
      } catch (e) {
        console.error('Save error for', key, e);
        setData((prev) => ({ ...prev, [key]: before }));
        flash('err', 'Could not save to the database — check your internet connection and try again.');
      }
    },
    [flash]
  );

  // Initial data load (public data only, because nobody is signed in yet)
  useEffect(() => {
    (async () => {
      await loadAll();
      setLoading(false);
    })();
  }, [loadAll]);

  const restoreSession = useCallback(
    async (user: User) => {
      try {
        const { data: profile } = await supabase.from('profiles').select('role, active').eq('id', user.id).maybeSingle();
        const isAdminUser = profile?.role === 'admin' && profile?.active !== false;
        // The first load ran before sign-in and could not read protected data. Reload now.
        const current = await loadAll();
        if (isAdminUser) {
          setRole('admin');
          return;
        }
        if (!loadedKeys.current.has('students')) return;
        const student = current.students.find((s) => s.uid === user.id);
        if (student) {
          setCurrentStudent(student);
          setRole('student');
        }
      } catch (e) {
        console.error('Auth session restore failed', e);
      }
    },
    [loadAll]
  );

  // Session restore (page refresh) and sign-out.
  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION' && session?.user) {
        const user = session.user;
        // Deferred: Supabase calls made directly inside this callback can deadlock.
        setTimeout(() => {
          void restoreSession(user);
        }, 0);
      } else if (event === 'SIGNED_OUT') {
        setRole(null);
        setCurrentStudent(null);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [restoreSession]);

  const loginAdmin = useCallback(
    async (email: string, password: string) => {
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !password) return { ok: false, error: 'Enter your administrator email and password.' };
      try {
        const { data: auth, error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
        if (error || !auth.user) throw error || new Error('no user');
        const { data: profile } = await supabase.from('profiles').select('role, active').eq('id', auth.user.id).maybeSingle();
        if (profile?.role !== 'admin' || profile?.active === false) {
          await supabase.auth.signOut();
          return { ok: false, error: 'This account is not authorised as an active administrator.' };
        }
        await loadAll();
        setRole('admin');
        return { ok: true };
      } catch (e) {
        console.error('Admin authentication failed', e);
        return { ok: false, error: 'Invalid administrator email or password.' };
      }
    },
    [loadAll]
  );

  const loginStudent = useCallback(
    async (email: string, password: string) => {
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !password) return { ok: false, error: 'Enter your email and password.' };
      try {
        const { data: auth, error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
        if (error || !auth.user) throw error || new Error('no user');
        const fresh = await loadAll();
        if (!loadedKeys.current.has('students')) {
          await supabase.auth.signOut();
          return { ok: false, error: 'Your student records could not be loaded. Please check your connection and try again.' };
        }
        const student = fresh.students.find((s) => s.uid === auth.user!.id);
        if (!student || !student.name) {
          await supabase.auth.signOut();
          return {
            ok: false,
            error: 'Your login is valid, but your registration details are missing. Please use "Register" with this same email and your password to complete them.',
          };
        }
        setCurrentStudent(student);
        setRole('student');
        return { ok: true };
      } catch (e) {
        console.error('Student authentication failed', e);
        return { ok: false, error: 'Invalid email or password. If you forgot your password, use the password-reset option below.' };
      }
    },
    [loadAll]
  );

  const registerStudent = useCallback(
    async (
      partial: Omit<Student, 'id' | 'uid' | 'photoPath' | 'aadhaarPath'>,
      password: string,
      files: { photo: File; aadhaar: File }
    ) => {
      const email = partial.email.trim().toLowerCase();
      try {
        // 1. The login. Either a brand-new account, or an existing (migrated) account
        //    whose student record was lost: it can register again with its old password.
        let user: User;
        const signUp = await supabase.auth.signUp({ email, password });
        if (signUp.error) {
          const exists = signUp.error.code === 'user_already_exists' || /already/i.test(signUp.error.message);
          if (!exists) {
            console.error('Supabase signUp failed:', signUp.error.code, signUp.error.status, signUp.error.message);
            const code = signUp.error.code ?? '';
            const msg = signUp.error.message ?? '';
            let error: string;
            if (code === 'weak_password') error = 'Password is too weak. Use at least 6 characters.';
            else if (code === 'email_address_invalid' || /invalid/i.test(msg) && /email/i.test(msg))
              error = 'This email address was not accepted. Please check it, or use a different email address.';
            else if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || signUp.error.status === 429)
              error = 'Too many sign-up attempts right now. Please wait a few minutes and try again.';
            else if (code === 'signup_disabled') error = 'New registrations are currently closed. Please contact the Institute.';
            else error = `Registration could not be completed (${msg || code || 'sign-up error'}). Please try again, or contact the Institute if it continues.`;
            return { ok: false, error };
          }
          const signIn = await supabase.auth.signInWithPassword({ email, password });
          if (signIn.error || !signIn.data.user) {
            return { ok: false, error: 'An account with this email already exists. Please log in, or use "Forgot password" to reset it.' };
          }
          user = signIn.data.user;
        } else {
          if (!signUp.data.session || !signUp.data.user) {
            // "Confirm email" is switched on in Supabase, so there is no session yet.
            console.error('Supabase "Confirm email" is on. Turn it off (Authentication > Sign In / Providers > Email).');
            return { ok: false, error: 'Registration is not available right now. Please contact the Institute.' };
          }
          user = signUp.data.user;
        }
        const uid = user.id;

        // 2. Already registered?
        const { data: existing, error: lookupError } = await supabase
          .from('students')
          .select('id, name')
          .eq('user_id', uid)
          .maybeSingle();
        if (lookupError) throw lookupError;
        if (existing?.name) return { ok: false, error: 'You are already registered. Please log in.' };

        // 3. Photo and Aadhaar copy (private storage, the student's own folder)
        let photoPath: string;
        let aadhaarPath: string;
        try {
          photoPath = await uploadStudentFile(uid, 'photo', files.photo);
          aadhaarPath = await uploadStudentFile(uid, 'aadhaar', files.aadhaar);
        } catch (uploadErr) {
          console.error('Registration upload failed', uploadErr);
          return { ok: false, error: 'Your photo / Aadhaar card could not be uploaded. Please check your connection and try again.' };
        }

        // 4. The student row. The ID (STU0001...) is assigned by the database.
        const row = toRow(TABLES.students, {
          ...partial,
          email,
          uid,
          photoPath: photoPath.split('#')[0],
          aadhaarPath: aadhaarPath.split('#')[0],
        });
        const query = existing
          ? supabase.from('students').update(row).eq('user_id', uid)
          : supabase.from('students').insert(row);
        const { data: saved, error: saveError } = await query.select().single();
        if (saveError || !saved) {
          console.error('Registration save failed', saveError);
          return { ok: false, error: 'Your registration could not be saved. Please try again.' };
        }

        // Load everything this student may see, so later saves work from current data.
        await loadAll();
        const student: Student = { ...toStudent(saved), photoPath, aadhaarPath };
        setCurrentStudent(student);
        setRole('student');
        return { ok: true, student };
      } catch (e) {
        console.error('Student registration failed', e);
        const reason = e instanceof Error ? e.message : (e as { message?: string })?.message;
        return {
          ok: false,
          error: `Registration could not be completed${reason ? ` (${reason})` : ''}. Please try again, or contact the Institute if it continues.`,
        };
      }
    },
    [loadAll]
  );

  const updateMyPhoto = useCallback(async (file: File) => {
    const student = currentStudentRef.current;
    if (!student) return { ok: false, error: 'Please log in again.' };
    const problem = validatePhoto(file);
    if (problem) return { ok: false, error: problem };
    try {
      const photoPath = await uploadStudentFile(student.uid, 'photo', file);
      const { error } = await supabase
        .from('students')
        .update({ photo_path: photoPath.split('#')[0] })
        .eq('user_id', student.uid);
      if (error) throw error;
      const updated: Student = { ...student, photoPath };
      setCurrentStudent(updated);
      setData((prev) => ({ ...prev, students: prev.students.map((s) => (s.id === student.id ? updated : s)) }));
      return { ok: true };
    } catch (e) {
      console.error('Photo update failed', e);
      return { ok: false, error: 'Could not upload your photo. Please try again.' };
    }
  }, []);

  const updateMyAadhaar = useCallback(async (file: File) => {
    const student = currentStudentRef.current;
    if (!student) return { ok: false, error: 'Please log in again.' };
    const problem = validateAadhaar(file);
    if (problem) return { ok: false, error: problem };
    try {
      const aadhaarPath = await uploadStudentFile(student.uid, 'aadhaar', file);
      const { error } = await supabase
        .from('students')
        .update({ aadhaar_path: aadhaarPath.split('#')[0] })
        .eq('user_id', student.uid);
      if (error) throw error;
      const updated: Student = { ...student, aadhaarPath };
      setCurrentStudent(updated);
      setData((prev) => ({ ...prev, students: prev.students.map((s) => (s.id === student.id ? updated : s)) }));
      return { ok: true };
    } catch (e) {
      console.error('Aadhaar update failed', e);
      return { ok: false, error: 'Could not upload your Aadhaar card. Please try again.' };
    }
  }, []);

  const updateMyProfile = useCallback(async (changes: ProfileChanges) => {
    const student = currentStudentRef.current;
    if (!student) return { ok: false, error: 'Please log in again.' };
    try {
      const { data: saved, error } = await supabase
        .from('students')
        .update(toRow(TABLES.students, changes))
        .eq('user_id', student.uid)
        .select()
        .single();
      if (error || !saved) throw error || new Error('not-found');
      const updated: Student = { ...toStudent(saved), photoPath: student.photoPath, aadhaarPath: student.aadhaarPath };
      setCurrentStudent(updated);
      setData((prev) => ({ ...prev, students: prev.students.map((s) => (s.id === student.id ? updated : s)) }));
      return { ok: true };
    } catch (e) {
      console.error('Profile update failed', e);
      return { ok: false, error: 'Could not save your profile. Please check your connection and try again.' };
    }
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return { ok: false, error: 'Enter your registered email first.' };
    try {
      // The link in the email opens the /reset-password page (see ResetPassword.tsx).
      const redirectTo = `${window.location.origin}${import.meta.env.BASE_URL}reset-password`;
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, { redirectTo });
      if (error) throw error;
      return { ok: true };
    } catch (e) {
      console.error('Password reset failed', e);
      return { ok: false, error: 'Unable to send the reset email. Check the email address and try again in a few minutes.' };
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await supabase.auth.signOut();
    } catch (e) {
      console.error('Logout failed', e);
    }
    setRole(null);
    setCurrentStudent(null);
    setMessage(null);
    // Drop the signed-in data and go back to the public catalogue only.
    await loadAll();
  }, [loadAll]);

  const value: PortalContextValue = {
    data,
    loading,
    role,
    currentStudent,
    message,
    flash,
    clearMessage,
    setCollection,
    reload,
    loginAdmin,
    loginStudent,
    registerStudent,
    updateMyPhoto,
    updateMyAadhaar,
    updateMyProfile,
    resetPassword,
    logout,
  };

  return <PortalContext.Provider value={value}>{children}</PortalContext.Provider>;
}

export function usePortal() {
  const ctx = useContext(PortalContext);
  if (!ctx) throw new Error('usePortal must be used within a PortalProvider');
  return ctx;
}
