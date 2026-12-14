import { useState } from 'react';
import { Modal } from './Common';
import { usePortal } from '../lib/PortalContext';
import { courseById, studentById, withdrawEnrollment, deleteEnrollment, enrollmentDeletionImpact } from '../lib/actions';

/** Lets an administrator either mark an enrollment as Withdrawn (records are kept)
 *  or delete it permanently (for enrollments made by mistake). */
export default function RemoveEnrollmentModal({ enrollmentId, onClose }: { enrollmentId: string; onClose: () => void }) {
  const portal = usePortal();
  const { data } = portal;
  const e = data.enrollments.find((x) => x.id === enrollmentId);
  const st = e && studentById(data.students, e.studentId);
  const c = e && courseById(data.courses, e.courseId);
  const alreadyWithdrawn = e?.status === 'Withdrawn';
  const [mode, setMode] = useState<'withdraw' | 'delete'>(alreadyWithdrawn ? 'delete' : 'withdraw');
  const [reason, setReason] = useState('');
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!e) return null;
  const impact = enrollmentDeletionImpact(data, e.id);

  async function submit() {
    setBusy(true);
    const problem = mode === 'withdraw' ? await withdrawEnrollment(portal, e!.id, reason) : await deleteEnrollment(portal, e!.id);
    setBusy(false);
    if (problem) portal.flash('err', problem);
    else onClose();
  }

  return (
    <Modal onClose={busy ? () => {} : onClose} maxWidth={520}>
      <h2 style={{ fontSize: 19, marginTop: 0 }}>Remove enrollment</h2>
      <div className="sub" style={{ marginBottom: 12 }}>
        <strong>{st ? st.name : e.studentId}</strong> · {c ? c.name : 'Course no longer listed'} · <span className="id-chip">{e.id}</span>
      </div>

      {!alreadyWithdrawn && (
        <label style={{ display: 'block', marginBottom: 10, cursor: 'pointer' }}>
          <input type="radio" checked={mode === 'withdraw'} onChange={() => { setMode('withdraw'); setSure(false); }} />{' '}
          <strong>Mark as withdrawn</strong> — student left mid-way
          <div className="sub" style={{ marginLeft: 22 }}>
            Keeps payments, results and certificates for your records. The student no longer counts as active and is skipped by fee reminders.
          </div>
        </label>
      )}
      <label style={{ display: 'block', marginBottom: 10, cursor: 'pointer' }}>
        <input type="radio" checked={mode === 'delete'} onChange={() => { setMode('delete'); setSure(false); }} />{' '}
        <strong>Delete permanently</strong> — enrolled by mistake
        <div className="sub" style={{ marginLeft: 22 }}>
          Erases the enrollment together with {impact.payments} payment record(s), {impact.results} result(s) and {impact.certificates} certificate(s),
          including uploaded files. This cannot be undone.
        </div>
      </label>

      {mode === 'withdraw' ? (
        <div className="field">
          <label>Reason (optional, saved with the enrollment)</label>
          <textarea rows={2} value={reason} onChange={(ev) => setReason(ev.target.value)} placeholder="e.g. Relocated, left after Level 2" disabled={busy} />
        </div>
      ) : (
        <label style={{ display: 'block', margin: '8px 0', fontSize: 13 }}>
          <input type="checkbox" checked={sure} onChange={(ev) => setSure(ev.target.checked)} disabled={busy} /> I understand this will permanently delete the enrollment.
        </label>
      )}

      <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
        <button className={mode === 'delete' ? 'btn rust' : 'btn gold'} disabled={busy || (mode === 'delete' && !sure)} onClick={submit}>
          {busy ? 'Working…' : mode === 'delete' ? 'Delete enrollment' : 'Mark as withdrawn'}
        </button>
        <button className="btn secondary" onClick={onClose} disabled={busy}>Cancel</button>
      </div>
    </Modal>
  );
}
