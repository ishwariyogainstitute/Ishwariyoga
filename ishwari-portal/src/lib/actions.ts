import { supabase } from './supabase';
import { nextId, parseDate, fmtMoney } from './utils';

const CERT_BUCKET = 'certificates';
import { sendEmail, emailReady } from './notifications';
import type { Course, Enrollment, Result, CertificateFile, PortalData, Payment } from '../types';
import type { usePortal } from './PortalContext';

type Portal = ReturnType<typeof usePortal>;

export function courseById(courses: Course[], id: string | null | undefined) {
  return courses.find((c) => c.id === id);
}
export function studentById(students: PortalData['students'], id: string | null | undefined) {
  return students.find((s) => s.id === id);
}

export async function addCourse(
  portal: Portal,
  input: { name: string; description: string; startDate: string; endDate: string; category: string; fee: number }
): Promise<string | null> {
  if (!input.name || !input.startDate || !input.endDate) return 'Course name, start date and end date are required.';
  if (parseDate(input.endDate) < parseDate(input.startDate)) return "End date can't be before the start date.";
  if (input.fee < 0) return "Fee can't be negative.";
  const course: Course = { id: nextId('CRS', portal.data.courses), ...input };
  await portal.setCollection('courses', [...portal.data.courses, course]);
  portal.flash('ok', `"${input.name}" has been published.`);
  return null;
}

export async function saveCourseEdit(
  portal: Portal,
  courseId: string,
  input: { name: string; description: string; startDate: string; endDate: string; category: string; fee: number }
): Promise<string | null> {
  if (!input.name || !input.startDate || !input.endDate) return 'Course name, start date and end date are required.';
  if (parseDate(input.endDate) < parseDate(input.startDate)) return "End date can't be before the start date.";
  if (input.fee < 0) return "Fee can't be negative.";
  const updated = portal.data.courses.map((c) => (c.id === courseId ? { ...c, ...input } : c));
  await portal.setCollection('courses', updated);
  portal.flash('ok', `"${input.name}" has been updated.`);
  return null;
}

export async function setEnrollmentStatus(
  portal: Portal,
  enrollmentId: string,
  newStatus: Enrollment['status'],
  note?: string
): Promise<string | null> {
  const e = portal.data.enrollments.find((x) => x.id === enrollmentId);
  if (!e) return 'Enrollment not found.';
  if (newStatus === 'Active' && !(note || '').trim() && !(e.paymentNote || '').trim()) {
    return 'Enter payment/transaction details for this student before marking them Active.';
  }
  const updated = portal.data.enrollments.map((x) =>
    x.id === enrollmentId
      ? {
          ...x,
          status: newStatus,
          statusUpdatedAt: new Date().toISOString(),
          paymentNote: note !== undefined ? note.trim() : x.paymentNote || '',
        }
      : x
  );
  await portal.setCollection('enrollments', updated);
  portal.flash('ok', `Status updated to ${newStatus}.`);
  const st = studentById(portal.data.students, e.studentId);
  const c = courseById(portal.data.courses, e.courseId);
  if (!st || !c) return null;
  if (newStatus === 'Active') {
    sendEmail(
      portal.data.settings,
      st.email,
      st.name,
      'Your enrollment is now Active',
      `Good news, ${st.name} — your enrollment for ${c.name} (Registration ID ${e.id}) is now Active. We look forward to having you in the course.`
    ).catch(() => {});
  } else if (newStatus === 'Pending') {
    sendEmail(
      portal.data.settings,
      st.email,
      st.name,
      'Payment confirmation pending',
      `Hi ${st.name}, we've received your registration for ${c.name} (Registration ID ${e.id}), but payment confirmation is still pending. Please complete your payment so we can activate your enrollment.`
    ).catch(() => {});
  }
  return null;
}

export async function saveEnrollmentNote(portal: Portal, enrollmentId: string, note: string) {
  const updated = portal.data.enrollments.map((x) => (x.id === enrollmentId ? { ...x, paymentNote: note.trim() } : x));
  await portal.setCollection('enrollments', updated);
  portal.flash('ok', 'Payment note saved.');
}

const LEVEL_RE = /^l?([1-6])$/i;

/** Normalizes free text like "L2", "Level 2", "2" into canonical "L2".
 *  Returns null if it doesn't resolve to a level 1-6. */
export function normalizeLevel(raw: string): string | null {
  const cleaned = raw.trim().toLowerCase().replace(/level/g, '').replace(/[\s-]+/g, '');
  const m = cleaned.match(LEVEL_RE);
  return m ? 'L' + m[1] : null;
}

export function upsertResultLocal(
  results: Result[],
  enrollmentId: string,
  level: string,
  score: string,
  grade: string,
  pass: boolean
): Result[] {
  const existing = results.find((r) => r.enrollmentId === enrollmentId && r.level === level);
  if (existing) {
    return results.map((r) =>
      r.enrollmentId === enrollmentId && r.level === level
        ? { ...r, score, grade, pass, publishedAt: new Date().toISOString() }
        : r
    );
  }
  const result: Result = {
    id: nextId('RES', results),
    enrollmentId,
    level,
    score,
    grade,
    pass,
    certificateId: 'CERT-' + enrollmentId + '-' + level,
    publishedAt: new Date().toISOString(),
  };
  return [...results, result];
}

export async function publishResult(
  portal: Portal,
  enrollmentId: string,
  level: string,
  score: string,
  grade: string,
  pass: boolean
): Promise<string | null> {
  if (score === '') return 'Enter a score before publishing.';
  const updated = upsertResultLocal(portal.data.results, enrollmentId, level, score, grade, pass);
  await portal.setCollection('results', updated);
  portal.flash('ok', `${level} result published. The student can now view it.`);
  const e = portal.data.enrollments.find((x) => x.id === enrollmentId);
  const st = e && studentById(portal.data.students, e.studentId);
  const c = e && courseById(portal.data.courses, e.courseId);
  if (st && c) {
    sendEmail(
      portal.data.settings,
      st.email,
      st.name,
      'Your result is published',
      `Your ${level} result for ${c.name}: Score ${score}${grade ? ', Grade ' + grade : ''} — ${pass ? 'Pass' : 'Fail'}.`
    ).catch(() => {});
  }
  return null;
}

export interface BulkResultsOutcome {
  updated: number;
  notFound: string[];
  touched: string[];
  error?: string;
}

export function processResultsCSVRows(
  rows: string[][],
  courseId: string,
  enrollments: Enrollment[],
  existingResults: Result[]
): { outcome: BulkResultsOutcome; nextResults: Result[] } {
  if (rows.length === 0) return { outcome: { updated: 0, notFound: [], touched: [], error: 'The file appears to be empty.' }, nextResults: existingResults };
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const idIdx = header.indexOf('registrationid');
  const scoreIdx = header.indexOf('score');
  const gradeIdx = header.indexOf('grade');
  const resultIdx = header.indexOf('result');
  const levelIdx = header.indexOf('level');
  if (idIdx === -1 || scoreIdx === -1) {
    return { outcome: { updated: 0, notFound: [], touched: [], error: 'CSV must include RegistrationID and Score columns.' }, nextResults: existingResults };
  }
  if (levelIdx === -1) {
    return { outcome: { updated: 0, notFound: [], touched: [], error: 'CSV must include a Level column (e.g. L1, L2 ... L6) — each course can have multiple levels.' }, nextResults: existingResults };
  }
  let results = existingResults;
  let updated = 0;
  const notFound: string[] = [];
  const touched: string[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r[idIdx]) continue;
    const regId = r[idIdx].trim();
    const enrollment = enrollments.find((e) => e.id === regId && e.courseId === courseId);
    if (!enrollment) {
      notFound.push(regId);
      continue;
    }
    const level = normalizeLevel(r[levelIdx] || '');
    if (!level) {
      notFound.push(`${regId} (invalid Level "${r[levelIdx] || ''}")`);
      continue;
    }
    const score = (r[scoreIdx] || '').trim();
    if (score === '') continue;
    const grade = gradeIdx > -1 ? (r[gradeIdx] || '').trim() : '';
    const passVal = resultIdx > -1 ? (r[resultIdx] || '').trim().toLowerCase() : '';
    const pass = passVal ? passVal.startsWith('p') : Number(score) >= 40;
    results = upsertResultLocal(results, enrollment.id, level, score, grade, pass);
    touched.push(`${enrollment.id}::${level}`);
    updated++;
  }
  return { outcome: { updated, notFound, touched }, nextResults: results };
}

export interface CertMappingRow { regId: string; certType: string; level: string; fileName: string }

const LEVEL_COL_RE = /^certificatel([1-6])$/;

/** Normalizes a CSV header like "Certificate - L1" or "Certificate -L5" into
 *  "certificatel1" / "certificatel5" for matching, ignoring spacing/hyphen
 *  variations between columns. */
function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[\s-]+/g, '');
}

/** Parses the certificate-mapping CSV. Each row can represent one or more
 *  level-certificates for a student (whichever "Certificate - Lx" columns
 *  are filled in on that row) — e.g. a student who cleared L1 and L2 of the
 *  same track in one sitting can have both filled on a single row, or use
 *  separate rows per level. certType carries the row's label (e.g.
 *  "YCB - Level2") through to the stored certificate for display. */
export function parseCertMappingRows(rows: string[][]): { rows?: CertMappingRow[]; error?: string } {
  if (rows.length === 0) return { error: 'The file appears to be empty.' };
  const header = rows[0].map(normalizeHeader);
  const idIdx = header.indexOf('registrationid');
  const typeIdx = header.indexOf('certificatetype');
  const levelCols: { idx: number; level: string }[] = [];
  header.forEach((h, idx) => {
    const m = h.match(LEVEL_COL_RE);
    if (m) levelCols.push({ idx, level: 'L' + m[1] });
  });
  if (idIdx === -1) return { error: 'CSV must include a RegistrationID column.' };
  if (levelCols.length === 0) return { error: 'CSV must include at least one "Certificate - L1".."L5" column.' };
  const out: CertMappingRow[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r[idIdx]) continue;
    const certType = typeIdx > -1 ? (r[typeIdx] || '').trim() : '';
    for (const { idx, level } of levelCols) {
      const fileName = (r[idx] || '').trim();
      if (!fileName) continue;
      out.push({ regId: r[idIdx].trim(), certType, level, fileName });
    }
  }
  return { rows: out };
}

export interface CertUploadSummary { uploaded: number; missingFiles: string[]; badRows: string[] }

export async function processCertificateUpload(
  portal: Portal,
  courseId: string,
  rows: CertMappingRow[],
  files: Record<string, File>
): Promise<CertUploadSummary> {
  let uploaded = 0;
  const missingFiles: string[] = [];
  const badRows: string[] = [];
  let certificates = portal.data.certificates;
  for (const row of rows) {
    const enrollment = portal.data.enrollments.find((e) => e.id === row.regId && e.courseId === courseId);
    if (!enrollment) {
      badRows.push(row.regId);
      continue;
    }
    const file = files[row.fileName];
    if (!file) {
      missingFiles.push(`${row.fileName} (${row.regId} ${row.level})`);
      continue;
    }
    try {
      // Storage keys must be plain characters, so the file name is cleaned for the path
      // (the original name is still saved in fileName for display).
      const safeName = row.fileName.replace(/[^\w.\-]+/g, '_');
      const path = `${courseId}/${enrollment.id}/${row.level}/${Date.now()}-${safeName}`;
      const { error: uploadError } = await supabase.storage
        .from(CERT_BUCKET)
        .upload(path, file, { upsert: true, contentType: file.type || undefined });
      if (uploadError) throw uploadError;
      const { data: signed } = await supabase.storage.from(CERT_BUCKET).createSignedUrl(path, 6 * 3600);
      const url = signed?.signedUrl ?? '';
      // Replace any existing certificate for this enrollment+level rather than
      // stacking duplicates when a level is re-uploaded.
      certificates = certificates.filter((c) => !(c.enrollmentId === enrollment.id && c.level === row.level));
      const cert: CertificateFile = {
        id: nextId('CERTF', certificates),
        enrollmentId: enrollment.id,
        courseId,
        certType: row.certType || row.level,
        level: row.level,
        fileName: row.fileName,
        url,
        storagePath: path,
        uploadedAt: new Date().toISOString(),
      };
      certificates = [...certificates, cert];
      uploaded++;
    } catch (err) {
      console.error('Certificate upload failed', err);
      badRows.push(`${row.regId} ${row.level} (${row.fileName})`);
    }
  }
  await portal.setCollection('certificates', certificates);
  if (uploaded > 0) portal.flash('ok', `Uploaded ${uploaded} certificate(s).`);
  return { uploaded, missingFiles, badRows };
}

export async function deleteCertificate(portal: Portal, certId: string) {
  const updated = portal.data.certificates.filter((c) => c.id !== certId);
  await portal.setCollection('certificates', updated);
  portal.flash('ok', 'Certificate removed.');
}

export async function confirmResetStudentPassword(portal: Portal, email: string): Promise<string | null> {
  const outcome = await portal.resetPassword(email);
  if (outcome.ok) return null;
  return outcome.error || `Could not send a password-reset email to ${email}. Check the address and try again.`;
}

export async function saveEmailSettings(portal: Portal, settings: PortalData['settings']) {
  await portal.setCollection('settings', settings);
  portal.flash('ok', 'Email settings saved.');
}

/** Student-supplied payment information. The proof image is optional. */
export interface PaymentInput {
  amount: number;
  reference: string;
  details: string;
  file: File | null;
}

const PAYMENT_BUCKET = 'payment-proofs';

/** Count records that would be removed with a course. */
export function courseDeletionImpact(data: PortalData, courseId: string) {
  const enrollmentIds = new Set(data.enrollments.filter((e) => e.courseId === courseId).map((e) => e.id));
  return {
    enrollments: enrollmentIds.size,
    payments: data.payments.filter((p) => enrollmentIds.has(p.enrollmentId)).length,
    results: data.results.filter((r) => enrollmentIds.has(r.enrollmentId)).length,
    certificates: data.certificates.filter((c) => c.courseId === courseId || enrollmentIds.has(c.enrollmentId)).length,
  };
}

/** Number of extra course rows sharing an ID with an earlier row. */
export function duplicateCourseEntries(courses: Course[]): number {
  const seen = new Set<string>();
  let duplicates = 0;
  for (const course of courses) {
    if (seen.has(course.id)) duplicates++;
    else seen.add(course.id);
  }
  return duplicates;
}

/** Keep the first occurrence of each course ID without touching enrollments. */
export async function removeDuplicateCourses(portal: Portal): Promise<string | null> {
  const seen = new Set<string>();
  const unique = portal.data.courses.filter((course) => {
    if (seen.has(course.id)) return false;
    seen.add(course.id);
    return true;
  });
  if (unique.length === portal.data.courses.length) return null;
  await portal.setCollection('courses', unique);
  portal.flash('ok', `Removed ${portal.data.courses.length - unique.length} duplicate course entr${portal.data.courses.length - unique.length === 1 ? 'y' : 'ies'}.`);
  return null;
}

/** Delete all dependent records and private files for one course. */
export async function deleteCourse(
  portal: Portal,
  courseId: string,
  confirmedWithEnrollments = false
): Promise<string | null> {
  const course = courseById(portal.data.courses, courseId);
  if (!course) return 'Course not found.';
  const impact = courseDeletionImpact(portal.data, courseId);
  if (impact.enrollments > 0 && !confirmedWithEnrollments) {
    return 'This course has enrollments. Confirm deletion before proceeding.';
  }

  const enrollmentIds = new Set(portal.data.enrollments.filter((e) => e.courseId === courseId).map((e) => e.id));
  const paymentRows = portal.data.payments.filter((p) => enrollmentIds.has(p.enrollmentId));
  const certificateRows = portal.data.certificates.filter((c) => c.courseId === courseId || enrollmentIds.has(c.enrollmentId));

  try {
    const proofPaths = paymentRows.map((p) => p.proofPath).filter((p): p is string => !!p);
    if (proofPaths.length) {
      const { error } = await supabase.storage.from(PAYMENT_BUCKET).remove(proofPaths);
      if (error) console.warn('Could not remove some payment proof files', error);
    }
    const certPaths = certificateRows.map((c) => (c as CertificateFile & { storagePath?: string }).storagePath).filter((p): p is string => !!p);
    if (certPaths.length) {
      const { error } = await supabase.storage.from(CERT_BUCKET).remove(certPaths);
      if (error) console.warn('Could not remove some certificate files', error);
    }

    await portal.setCollection('payments', portal.data.payments.filter((p) => !enrollmentIds.has(p.enrollmentId)));
    await portal.setCollection('results', portal.data.results.filter((r) => !enrollmentIds.has(r.enrollmentId)));
    await portal.setCollection('certificates', portal.data.certificates.filter((c) => c.courseId !== courseId && !enrollmentIds.has(c.enrollmentId)));
    await portal.setCollection('enrollments', portal.data.enrollments.filter((e) => e.courseId !== courseId));
    await portal.setCollection('courses', portal.data.courses.filter((c) => c.id !== courseId));
    portal.flash('ok', `Deleted "${course.name}" and its associated records.`);
    return null;
  } catch (error) {
    console.error('Course deletion failed', error);
    return 'Could not delete the course and its associated records. Please reload and try again.';
  }
}

/** Delete a selected set of courses after the admin has reviewed the impact. */
export async function deleteCourses(portal: Portal, courseIds: string[]): Promise<string | null> {
  const ids = new Set(courseIds);
  if (!ids.size) return null;
  const enrollmentIds = new Set(portal.data.enrollments.filter((e) => ids.has(e.courseId)).map((e) => e.id));
  const payments = portal.data.payments.filter((p) => enrollmentIds.has(p.enrollmentId));
  const certificates = portal.data.certificates.filter((c) => ids.has(c.courseId) || enrollmentIds.has(c.enrollmentId));
  try {
    const proofPaths = payments.map((p) => p.proofPath).filter((p): p is string => !!p);
    if (proofPaths.length) {
      const { error } = await supabase.storage.from(PAYMENT_BUCKET).remove(proofPaths);
      if (error) console.warn('Could not remove some payment proof files', error);
    }
    const certPaths = certificates
      .map((c) => (c as CertificateFile & { storagePath?: string }).storagePath)
      .filter((p): p is string => !!p);
    if (certPaths.length) {
      const { error } = await supabase.storage.from(CERT_BUCKET).remove(certPaths);
      if (error) console.warn('Could not remove some certificate files', error);
    }
    await portal.setCollection('payments', portal.data.payments.filter((p) => !enrollmentIds.has(p.enrollmentId)));
    await portal.setCollection('results', portal.data.results.filter((r) => !enrollmentIds.has(r.enrollmentId)));
    await portal.setCollection('certificates', portal.data.certificates.filter((c) => !ids.has(c.courseId) && !enrollmentIds.has(c.enrollmentId)));
    await portal.setCollection('enrollments', portal.data.enrollments.filter((e) => !ids.has(e.courseId)));
    await portal.setCollection('courses', portal.data.courses.filter((c) => !ids.has(c.id)));
    portal.flash('ok', `Deleted ${ids.size} course(s) and their associated records.`);
    return null;
  } catch (error) {
    console.error('Bulk course deletion failed', error);
    return 'Could not delete the selected courses and their associated records. Please reload and try again.';
  }
}

export function paymentsForEnrollment(payments: Payment[], enrollmentId: string): Payment[] {
  return payments
    .filter((p) => p.enrollmentId === enrollmentId)
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
}

export function totalPaid(payments: Payment[], enrollmentId: string): number {
  return paymentsForEnrollment(payments, enrollmentId).reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
}

/** Save an additional payment instalment for an existing enrollment. */
export async function addPayment(
  portal: Portal,
  enrollmentId: string,
  input: PaymentInput
): Promise<string | null> {
  const enrollment = portal.data.enrollments.find((e) => e.id === enrollmentId);
  const student = enrollment && studentById(portal.data.students, enrollment.studentId);
  if (!enrollment || !student) return 'Enrollment or student record not found.';
  if (!Number.isFinite(input.amount) || input.amount <= 0) return 'Enter a valid payment amount greater than zero.';
  if (!input.reference.trim()) return 'Enter the transaction reference.';
  let proofPath: string | undefined;
  try {
    if (input.file) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(input.file.type)) {
        return 'Payment snapshot must be a JPG, PNG or WebP image.';
      }
      if (input.file.size > 5 * 1024 * 1024) return 'Payment snapshot must be 5 MB or smaller.';
      const safeName = input.file.name.replace(/[^\w.\-]+/g, '_');
      proofPath = `${student.uid}/${enrollment.id}/${Date.now()}-${safeName}`;
      const { error } = await supabase.storage.from(PAYMENT_BUCKET).upload(proofPath, input.file, {
        upsert: false,
        contentType: input.file.type,
      });
      if (error) throw error;
    }

    const payment: Payment = {
      id: nextId('PAY', portal.data.payments),
      enrollmentId,
      studentId: student.id,
      amount: input.amount,
      reference: input.reference.trim(),
      details: input.details.trim(),
      proofPath,
      submittedAt: new Date().toISOString(),
      adminComment: '',
      commentUpdatedAt: null,
    };
    await portal.setCollection('payments', [...portal.data.payments, payment]);
    portal.flash('ok', 'Payment details submitted.');
    return null;
  } catch (error) {
    console.error('Payment submission failed', error);
    if (proofPath) await supabase.storage.from(PAYMENT_BUCKET).remove([proofPath]);
    return 'Could not submit payment details. Please try again.';
  }
}

/** Update the institute's comment on a payment. */
export async function savePaymentComment(
  portal: Portal,
  paymentId: string,
  comment: string
): Promise<string | null> {
  const payment = portal.data.payments.find((p) => p.id === paymentId);
  if (!payment) return 'Payment record not found.';
  const updated = portal.data.payments.map((p) =>
    p.id === paymentId
      ? { ...p, adminComment: comment.trim(), commentUpdatedAt: new Date().toISOString() }
      : p
  );
  await portal.setCollection('payments', updated);
  portal.flash('ok', 'Payment comment saved.');
  return null;
}

/** Enroll the current student and optionally submit the first instalment. */
export async function enrollInCourse(
  portal: Portal,
  courseId: string,
  payment?: PaymentInput
): Promise<string | null> {
  const course = courseById(portal.data.courses, courseId);
  const student = portal.currentStudent;
  if (!course || !student) return 'Course or student record not found.';
  const fee = Number(course.fee) || 0;
  if (fee > 0 && !payment) return 'Please enter your payment details before enrolling.';
  if (payment) {
    if (!Number.isFinite(payment.amount) || payment.amount <= 0) return 'Enter a valid payment amount greater than zero.';
    if (!payment.reference.trim()) return 'Enter the transaction reference.';
  }

  const enrolledAt = new Date().toISOString();
  try {
    const { data: row, error } = await supabase
      .from('enrollments')
      .insert({
        student_id: student.id,
        course_id: courseId,
        enrolled_at: enrolledAt,
        fee,
        status: 'In Review',
        payment_note: '',
      })
      .select()
      .single();
    if (error || !row) throw error || new Error('Enrollment insert returned no row');

    // Refresh so addPayment can resolve the database-assigned enrollment ID.
    await portal.reload();
    if (payment) {
      const paymentError = await addPayment(portal, row.id, payment);
      if (paymentError) {
        // Avoid leaving an enrollment without the first payment the student supplied.
        await supabase.from('enrollments').delete().eq('id', row.id);
        await portal.reload();
        return paymentError;
      }
    }

    await portal.reload();
    portal.flash('ok', `You're enrolled. Registration ID: ${row.id}. Your status is In Review — we'll confirm it shortly.`);
    sendEmail(
      portal.data.settings,
      student.email,
      student.name,
      'Course enrollment received',
      `You're enrolled in ${course.name}. Your Registration ID is ${row.id}.${fee > 0 ? ` Fee: ${fmtMoney(fee)}.` : ''} Your enrollment status is currently In Review — we'll update you once it's confirmed.`
    ).catch(() => {});
    return null;
  } catch (error) {
    console.error('Enrollment failed', error);
    return 'Could not complete your enrollment. Please try again.';
  }
}


/* ------------------------------------------------------------------ */
/* Withdraw / delete an enrollment, and payment reminders              */
/* ------------------------------------------------------------------ */

/** Records that would be erased if an enrollment were deleted. */
export function enrollmentDeletionImpact(data: PortalData, enrollmentId: string) {
  return {
    payments: data.payments.filter((p) => p.enrollmentId === enrollmentId).length,
    results: data.results.filter((r) => r.enrollmentId === enrollmentId).length,
    certificates: data.certificates.filter((c) => c.enrollmentId === enrollmentId).length,
  };
}

/** Student left mid-way: keep every record, but mark the enrollment Withdrawn.
 *  The reason is appended to the enrollment's note so there is a permanent trail. */
export async function withdrawEnrollment(
  portal: Portal,
  enrollmentId: string,
  reason: string
): Promise<string | null> {
  const e = portal.data.enrollments.find((x) => x.id === enrollmentId);
  if (!e) return 'Enrollment not found.';
  if (e.status === 'Withdrawn') return 'This enrollment is already marked as withdrawn.';
  const today = new Date().toISOString().slice(0, 10);
  const line = `Withdrawn on ${today}${reason.trim() ? ': ' + reason.trim() : ''}`;
  const note = [(e.paymentNote || '').trim(), line].filter(Boolean).join('\n');
  const updated = portal.data.enrollments.map((x) =>
    x.id === enrollmentId
      ? { ...x, status: 'Withdrawn' as const, statusUpdatedAt: new Date().toISOString(), paymentNote: note }
      : x
  );
  await portal.setCollection('enrollments', updated);
  portal.flash('ok', 'Enrollment marked as withdrawn. Payment history, results and certificates are kept.');
  return null;
}

/** Permanently remove one enrollment together with its payments, results,
 *  certificates and the uploaded files behind them. Cannot be undone. */
export async function deleteEnrollment(portal: Portal, enrollmentId: string): Promise<string | null> {
  const e = portal.data.enrollments.find((x) => x.id === enrollmentId);
  if (!e) return 'Enrollment not found.';
  const paymentRows = portal.data.payments.filter((p) => p.enrollmentId === enrollmentId);
  const certRows = portal.data.certificates.filter((c) => c.enrollmentId === enrollmentId);
  try {
    const proofPaths = paymentRows.map((p) => p.proofPath).filter((p): p is string => !!p);
    if (proofPaths.length) {
      const { error } = await supabase.storage.from(PAYMENT_BUCKET).remove(proofPaths);
      if (error) console.warn('Could not remove some payment proof files', error);
    }
    const certPaths = certRows.map((c) => c.storagePath).filter((p): p is string => !!p);
    if (certPaths.length) {
      const { error } = await supabase.storage.from(CERT_BUCKET).remove(certPaths);
      if (error) console.warn('Could not remove some certificate files', error);
    }
    // Child records first, then the enrollment itself.
    await portal.setCollection('payments', portal.data.payments.filter((p) => p.enrollmentId !== enrollmentId));
    await portal.setCollection('results', portal.data.results.filter((r) => r.enrollmentId !== enrollmentId));
    await portal.setCollection('certificates', portal.data.certificates.filter((c) => c.enrollmentId !== enrollmentId));
    await portal.setCollection('enrollments', portal.data.enrollments.filter((x) => x.id !== enrollmentId));
    portal.flash('ok', 'Enrollment deleted.');
    return null;
  } catch (error) {
    console.error('Enrollment deletion failed', error);
    return 'Could not delete the enrollment. Please reload and try again.';
  }
}

/** Balance still owed on an enrollment (never negative). */
export function balanceDue(data: PortalData, enrollmentId: string): number {
  const e = data.enrollments.find((x) => x.id === enrollmentId);
  if (!e) return 0;
  return Math.max(0, (Number(e.fee) || 0) - totalPaid(data.payments, enrollmentId));
}

export interface ReminderSummary { sent: number; failed: string[]; skipped: string[] }

/** Email a "please pay the remaining fees" reminder to each selected student's
 *  registered email address. Withdrawn enrollments and fully paid ones are skipped. */
export async function sendPaymentReminders(
  portal: Portal,
  enrollmentIds: string[],
  extraNote = ''
): Promise<ReminderSummary | string> {
  if (!emailReady(portal.data.settings)) {
    return 'Email is not set up. Add your EmailJS Service ID, Template ID and Public Key under "Email settings" first.';
  }
  const summary: ReminderSummary = { sent: 0, failed: [], skipped: [] };
  for (const id of enrollmentIds) {
    const e = portal.data.enrollments.find((x) => x.id === id);
    const st = e && studentById(portal.data.students, e.studentId);
    const c = e && courseById(portal.data.courses, e.courseId);
    if (!e || !st || !c || !st.email) {
      summary.skipped.push(id);
      continue;
    }
    const balance = balanceDue(portal.data, id);
    if (e.status === 'Withdrawn' || balance <= 0) {
      summary.skipped.push(`${st.name} (${id})`);
      continue;
    }
    const paid = totalPaid(portal.data.payments, id);
    const message =
      `Dear ${st.name},\n\n` +
      `This is a friendly reminder that a balance of ${fmtMoney(balance)} is pending for your enrollment in ${c.name} ` +
      `(Registration ID ${e.id}).\n\n` +
      `Course fee: ${fmtMoney(e.fee)}\nPaid so far: ${fmtMoney(paid)}\nBalance due: ${fmtMoney(balance)}\n\n` +
      `Please complete the payment and submit the transaction details from the "My enrollments" section of the student portal.` +
      (extraNote.trim() ? `\n\n${extraNote.trim()}` : '') +
      `\n\nIf you have already paid, please ignore this message or reply to this email.\n\nWith regards,\nIshwari Yoga Institute`;
    const ok = await sendEmail(portal.data.settings, st.email, st.name, `Reminder: balance fee due for ${c.name}`, message);
    if (ok) summary.sent++;
    else summary.failed.push(`${st.name} (${st.email})`);
  }
  return summary;
}

/** A student withdraws from their own enrollment. Allowed only while the
 *  enrollment is still In Review; once the admin has approved or processed it,
 *  only an administrator can withdraw or delete it. The database enforces the
 *  same rule (see student_withdraw.sql), so this check is for friendly messages. */
export async function withdrawMyEnrollment(
  portal: Portal,
  enrollmentId: string,
  reason: string
): Promise<string | null> {
  const student = portal.currentStudent;
  const e = portal.data.enrollments.find((x) => x.id === enrollmentId);
  if (!student || !e || e.studentId !== student.id) return 'Enrollment not found.';
  if (e.status !== 'In Review') {
    return 'This enrollment has already been processed by the institute. Please contact the institute to withdraw.';
  }
  try {
    const { error } = await supabase.rpc('withdraw_my_enrollment', {
      p_enrollment_id: enrollmentId,
      p_reason: reason.trim(),
    });
    if (error) throw error;
    await portal.reload();
    portal.flash('ok', 'You have withdrawn from this course.');
    return null;
  } catch (error: any) {
    console.error('Student withdrawal failed', error);
    if (error?.message?.includes('not in review')) {
      await portal.reload();
      return 'This enrollment has already been processed by the institute. Please contact the institute to withdraw.';
    }
    return 'Could not withdraw. Please try again or contact the institute.';
  }
}
