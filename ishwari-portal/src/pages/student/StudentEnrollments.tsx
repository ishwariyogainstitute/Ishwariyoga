import { useState } from 'react';
import { SectionLabel, Empty, AdmissionBadge, Modal } from '../../components/Common';
import { usePortal } from '../../lib/PortalContext';
import { fmtDate, fmtMoney } from '../../lib/utils';
import { courseById, totalPaid, withdrawMyEnrollment } from '../../lib/actions';

export default function StudentEnrollments() {
  const portal = usePortal();
  const { data, currentStudent } = portal;
  const [withdrawingId, setWithdrawingId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  if (!currentStudent) return null;

  const mine = data.enrollments
    .filter((e) => e.studentId === currentStudent.id)
    .sort((a, b) => b.enrolledAt.localeCompare(a.enrolledAt));
  const target = mine.find((e) => e.id === withdrawingId);
  const targetCourse = target && courseById(data.courses, target.courseId);

  function close() {
    setWithdrawingId(null);
    setReason('');
  }

  async function confirmWithdraw() {
    if (!withdrawingId) return;
    setBusy(true);
    const problem = await withdrawMyEnrollment(portal, withdrawingId, reason);
    setBusy(false);
    if (problem) portal.flash('err', problem);
    close();
  }

  return (
    <>
      <SectionLabel>MY ENROLLMENTS ({mine.length})</SectionLabel>
      {mine.length === 0 ? (
        <Empty>You haven't enrolled in any course yet.</Empty>
      ) : (
        <>
          <table>
            <tbody>
              <tr><th>Registration ID</th><th>Course</th><th>Dates</th><th>Fee</th><th>Paid</th><th>Enrollment status</th><th></th></tr>
              {mine.map((e) => {
                const c = courseById(data.courses, e.courseId);
                return (
                  <tr key={e.id}>
                    <td><span className="id-chip">{e.id}</span></td>
                    <td>{c ? c.name : '—'}</td>
                    <td>{c ? `${fmtDate(c.startDate)} – ${fmtDate(c.endDate)}` : '—'}</td>
                    <td>{fmtMoney(e.fee)}</td>
                    <td>{fmtMoney(totalPaid(data.payments, e.id))}</td>
                    <td><AdmissionBadge status={e.status} /></td>
                    <td>
                      {e.status === 'In Review' && (
                        <button className="btn small rust" onClick={() => setWithdrawingId(e.id)}>Withdraw</button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div style={{ marginTop: 12, fontSize: 12, color: 'var(--ink-soft)' }}>
            The institute confirms your enrollment after checking payment — you'll get an email as soon as your status changes.
            You can withdraw yourself only while your enrollment is <strong>In Review</strong>; after it is approved, please contact the
            institute. Your payments are listed under <strong>Payment details</strong>.
          </div>
        </>
      )}

      {target && (
        <Modal onClose={busy ? () => {} : close} maxWidth={480}>
          <h2 style={{ fontSize: 19, marginTop: 0 }}>Withdraw from course?</h2>
          <div className="sub" style={{ marginBottom: 10 }}>
            <strong>{targetCourse ? targetCourse.name : 'This course'}</strong> · <span className="id-chip">{target.id}</span>
          </div>
          <div style={{ fontSize: 13.5, lineHeight: 1.5 }}>
            Your enrollment will be marked as withdrawn. Any payment you have already submitted stays on record — please contact
            the institute about refunds.
          </div>
          <div className="field" style={{ marginTop: 12 }}>
            <label>Reason (optional)</label>
            <textarea rows={2} value={reason} onChange={(ev) => setReason(ev.target.value)} disabled={busy} />
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
            <button className="btn rust" onClick={confirmWithdraw} disabled={busy}>{busy ? 'Withdrawing…' : 'Yes, withdraw'}</button>
            <button className="btn secondary" onClick={close} disabled={busy}>Keep my enrollment</button>
          </div>
        </Modal>
      )}
    </>
  );
}
