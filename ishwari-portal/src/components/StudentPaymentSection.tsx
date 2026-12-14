import { useState } from 'react';
import { usePortal } from '../lib/PortalContext';
import { fmtMoney } from '../lib/utils';
import { courseById, addPayment, paymentsForEnrollment, totalPaid } from '../lib/actions';
import {
  PaymentFields, PaymentBox, ProofButton, MoneySummary, fmtDateTime,
  emptyDraft, draftToInput, type PaymentDraft,
} from './PaymentUI';
import type { Enrollment } from '../types';

export default function PaymentSection({ enrollment }: { enrollment: Enrollment }) {
  const portal = usePortal();
  const { data } = portal;
  const course = courseById(data.courses, enrollment.courseId);
  const payments = paymentsForEnrollment(data.payments, enrollment.id);
  const paid = totalPaid(data.payments, enrollment.id);

  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<PaymentDraft>(emptyDraft);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit() {
    setError(null);
    setSaving(true);
    const problem = await addPayment(portal, enrollment.id, draftToInput(draft));
    setSaving(false);
    if (problem) {
      setError(problem);
      return;
    }
    setDraft(emptyDraft);
    setOpen(false);
  }

  return (
    <div className="panel" style={{ marginTop: 16 }}>
      <h3 style={{ margin: 0 }}>
        Payments — {course ? course.name : 'Course'} <span className="id-chip">{enrollment.id}</span>
      </h3>
      <div style={{ margin: '6px 0 10px' }}>
        <MoneySummary fee={enrollment.fee} paid={paid} />
      </div>

      {payments.length === 0 ? (
        <div className="sub">No payments recorded yet.</div>
      ) : (
        <table>
          <tbody>
            <tr><th>Date</th><th>Amount</th><th>Reference</th><th>Details &amp; institute comments</th><th>Snapshot</th></tr>
            {payments.map((p) => (
              <tr key={p.id}>
                <td>{fmtDateTime(p.submittedAt)}</td>
                <td>{fmtMoney(p.amount)}</td>
                <td>{p.reference}</td>
                <td style={{ minWidth: 220 }}><PaymentBox p={p} /></td>
                <td>{p.proofPath ? <ProofButton path={p.proofPath} /> : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {open ? (
        <div style={{ marginTop: 14 }}>
          {error && <div className="msg err">{error}</div>}
          <PaymentFields draft={draft} onChange={setDraft} disabled={saving} />
          <button className="btn green" onClick={submit} disabled={saving}>
            {saving ? 'Submitting…' : 'Submit payment details'}
          </button>{' '}
          <button className="btn secondary" onClick={() => { setOpen(false); setError(null); }} disabled={saving}>
            Cancel
          </button>
        </div>
      ) : enrollment.status === 'Withdrawn' ? (
        <div className="sub" style={{ marginTop: 14 }}>This enrollment has been withdrawn, so no further payments can be added.</div>
      ) : (
        <div style={{ marginTop: 14 }}>
          <button className="btn gold" onClick={() => setOpen(true)}>Add next payment</button>
        </div>
      )}
    </div>
  );
}
