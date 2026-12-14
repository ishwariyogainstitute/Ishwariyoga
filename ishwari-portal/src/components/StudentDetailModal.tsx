import { useState } from 'react';
import { Modal, AdmissionBadge } from './Common';
import Avatar from './Avatar';
import { usePortal } from '../lib/PortalContext';
import { fmtDate, fmtMoney } from '../lib/utils';
import { confirmResetStudentPassword, courseById } from '../lib/actions';
import { getStudentFileUrl } from '../lib/uploads';
import type { Student } from '../types';

/** Admin window with everything about one student: registration form, enrolled
 *  courses with status, results and certificate download links. */
export default function StudentDetailModal({ student, onClose }: { student: Student; onClose: () => void }) {
  const portal = usePortal();
  const { data } = portal;
  const [resetting, setResetting] = useState(false);
  const [aadhaarImage, setAadhaarImage] = useState<string | null>(null);

  const enrollments = data.enrollments
    .filter((e) => e.studentId === student.id)
    .sort((a, b) => b.enrolledAt.localeCompare(a.enrolledAt));

  // Aadhaar copies are loaded only when an admin asks to see one, and are shown
  // right here in the window (Firestore security rules decide who may read them).
  async function openAadhaar() {
    if (!student.aadhaarPath) return;
    try {
      setAadhaarImage(await getStudentFileUrl(student.aadhaarPath));
    } catch (e) {
      console.error('Could not open Aadhaar copy', e);
      portal.flash('err', 'Could not open the Aadhaar copy. Check the Firestore security rules allow administrators to read it.');
    }
  }

  async function doReset() {
    const err = await confirmResetStudentPassword(portal, student.email);
    if (err) portal.flash('err', err);
    else portal.flash('ok', `Password reset email sent to ${student.email}.`);
    setResetting(false);
    onClose();
  }

  if (resetting) {
    return (
      <Modal onClose={() => setResetting(false)} maxWidth={420}>
        <h2 style={{ fontSize: 18 }}>Reset password — {student.name}</h2>
        <div className="sub">
          This sends a Firebase password-reset email to <strong>{student.email}</strong>. There's no way to set a password for a
          student directly from the admin panel — Firebase requires the student to confirm the change themselves via email.
        </div>
        <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
          <button className="btn green" onClick={doReset}>Send reset email</button>
          <button className="btn secondary" onClick={() => setResetting(false)}>Cancel</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal onClose={onClose} maxWidth={680}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <Avatar name={student.name} photoPath={student.photoPath} size={72} />
        <div>
          <h2 style={{ fontSize: 19 }}>{student.name}</h2>
          <div className="sub" style={{ marginTop: 2 }}>{student.id} · Full registration details</div>
        </div>
      </div>
      <div className="profile-grid">
        <div><label>Date of birth</label><div>{fmtDate(student.dob)}</div></div>
        <div><label>Age</label><div>{student.age ?? '—'}</div></div>
        <div><label>Gender</label><div>{student.gender || '—'}</div></div>
        <div><label>Occupation</label><div>{student.occupation || '—'}</div></div>
        <div><label>Mobile</label><div>{student.mobile || '—'}</div></div>
        <div><label>Email</label><div>{student.email}</div></div>
        <div style={{ gridColumn: '1/-1' }}><label>Address</label><div>{student.address || '—'}</div></div>
        <div style={{ gridColumn: '1/-1' }}>
          <label>Aadhaar card</label>
          {student.aadhaarPath ? (
            <>
              <button className="btn small secondary" onClick={() => (aadhaarImage ? setAadhaarImage(null) : openAadhaar())}>
                {aadhaarImage ? 'Hide Aadhaar copy' : 'View Aadhaar copy'}
              </button>
              {aadhaarImage && (
                <img src={aadhaarImage} alt="Aadhaar card" style={{ display: 'block', marginTop: 10, maxWidth: '100%', border: '1px solid var(--line)', borderRadius: 6 }} />
              )}
            </>
          ) : (
            <div>Not uploaded (registered before this was required)</div>
          )}
        </div>
        <div><label>Education</label><div>{student.education || '—'}</div></div>
        <div><label>Preferred exam language</label><div>{student.examLanguage || '—'}</div></div>
        <div style={{ gridColumn: '1/-1' }}>
          <label>Prior yoga knowledge / certification</label>
          <div>{student.priorYoga === 'yes' ? `Yes — ${student.priorYogaDetail || ''}` : 'No'}</div>
        </div>
        <div style={{ gridColumn: '1/-1' }}>
          <label>Medical history / condition</label>
          <div>{student.medical === 'yes' ? `Yes — ${student.medicalDetail || ''}` : 'No'}</div>
        </div>
        <div style={{ gridColumn: '1/-1' }}><label>Statement of purpose</label><div>{student.purpose || '—'}</div></div>
        <div style={{ gridColumn: '1/-1' }}>
          <label>Registered</label>
          <div>{fmtDate(student.registeredAt.slice(0, 10))} · Terms agreed: {student.agreedAt ? 'Yes' : 'No'}</div>
        </div>
      </div>

      <div style={{ marginTop: 18 }}>
        <label style={{ display: 'block', marginBottom: 6 }}>Enrolled courses ({enrollments.length})</label>
        {enrollments.length === 0 ? (
          <div className="sub">This student has not enrolled in any course yet.</div>
        ) : (
          enrollments.map((e) => {
            const c = courseById(data.courses, e.courseId);
            const certs = data.certificates
              .filter((f) => f.enrollmentId === e.id)
              .sort((a, b) => a.level.localeCompare(b.level, undefined, { numeric: true }));
            const results = data.results
              .filter((r) => r.enrollmentId === e.id)
              .sort((a, b) => a.level.localeCompare(b.level, undefined, { numeric: true }));
            return (
              <div key={e.id} style={{ border: '1px solid var(--line)', borderRadius: 6, padding: '10px 12px', marginBottom: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
                  <div style={{ fontWeight: 600 }}>{c ? c.name : 'Course no longer listed'}</div>
                  <AdmissionBadge status={e.status} />
                </div>
                <div className="sub" style={{ marginTop: 4 }}>
                  {e.id} · Enrolled {fmtDate(e.enrolledAt.slice(0, 10))} · Fee {fmtMoney(e.fee)}
                </div>
                {e.paymentNote && <div className="sub" style={{ marginTop: 2 }}>Payment: {e.paymentNote}</div>}
                {results.map((r) => (
                  <div key={r.id} className="sub" style={{ marginTop: 2 }}>
                    Result {r.level}: score {r.score || '—'}{r.grade ? `, grade ${r.grade}` : ''} · {r.pass ? 'Pass' : 'Not passed'}
                  </div>
                ))}
                <div style={{ marginTop: 8 }}>
                  {certs.length === 0 ? (
                    <span className="sub">No certificate uploaded yet.</span>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {certs.map((f) => (
                        <a
                          key={f.id}
                          className="btn small gold"
                          href={f.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          download
                        >
                          Download certificate{f.level ? ` — ${f.level}` : ''}{f.certType && f.certType !== f.level ? ` (${f.certType})` : ''}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
      <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
        <button className="btn secondary small" onClick={() => setResetting(true)}>Reset password</button>
        <button className="btn secondary" onClick={onClose}>Close</button>
      </div>
    </Modal>
  );
}
