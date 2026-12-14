import { useState } from 'react';
import { SectionLabel, Empty, AdmissionBadge, Modal } from '../../components/Common';
import { usePortal } from '../../lib/PortalContext';
import { fmtMoney, parseDate } from '../../lib/utils';
import { paymentsForEnrollment, totalPaid, savePaymentComment, studentById, balanceDue, sendPaymentReminders, courseById, type ReminderSummary } from '../../lib/actions';
import { ProofButton, MoneySummary, fmtDateTime } from '../../components/PaymentUI';
import type { Payment } from '../../types';

function PaymentRow({ p }: { p: Payment }) {
  const portal = usePortal();
  const [comment, setComment] = useState(p.adminComment || '');
  const [saving, setSaving] = useState(false);
  const changed = comment.trim() !== (p.adminComment || '').trim();

  async function save() {
    setSaving(true);
    const problem = await savePaymentComment(portal, p.id, comment);
    setSaving(false);
    if (problem) portal.flash('err', problem);
  }

  return (
    <div style={{ borderTop: '1px solid var(--line)', padding: '12px 0' }}>
      <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
        <span className="id-chip">{p.id}</span>
        <strong>{fmtMoney(p.amount)}</strong>
        <span>Ref: {p.reference}</span>
        <span style={{ color: 'var(--ink-soft)', fontSize: 12 }}>{fmtDateTime(p.submittedAt)}</span>
        {p.proofPath ? <ProofButton path={p.proofPath} /> : <span style={{ fontSize: 12, color: 'var(--ink-soft)' }}>No snapshot</span>}
      </div>
      <div className="row2">
        <div className="field">
          <label>Payment details (entered by student)</label>
          <textarea rows={3} readOnly value={p.details || ''} style={{ background: '#F7F5EE' }} />
        </div>
        <div className="field">
          <label>Comment for the student (shown to them and emailed)</label>
          <textarea
            rows={3}
            value={comment}
            placeholder="e.g. Amount does not match the bank statement — please re-check the reference."
            onChange={(e) => setComment(e.target.value)}
            disabled={saving}
          />
        </div>
      </div>
      <button className="btn small gold" onClick={save} disabled={!changed || saving}>
        {saving ? 'Saving…' : 'Save comment'}
      </button>
      {p.commentUpdatedAt && (
        <span style={{ marginLeft: 10, fontSize: 12, color: 'var(--ink-soft)' }}>
          Last comment: {fmtDateTime(p.commentUpdatedAt)}
        </span>
      )}
    </div>
  );
}

export default function AdminPayments() {
  const portal = usePortal();
  const { data } = portal;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [extraNote, setExtraNote] = useState('');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<ReminderSummary | null>(null);
  const courses = [...data.courses].sort(
    (a, b) => parseDate(b.startDate).getTime() - parseDate(a.startDate).getTime()
  );
  // No course is pre-selected: the administrator chooses one.
  const [courseId, setCourseId] = useState('');

  const enrollments = data.enrollments
    .filter((e) => e.courseId === courseId)
    .sort((a, b) => a.enrolledAt.localeCompare(b.enrolledAt));

  // Only students who still owe money and have not withdrawn can be reminded.
  const remindable = enrollments.filter((e) => e.status !== 'Withdrawn' && balanceDue(data, e.id) > 0);
  const chosen = remindable.filter((e) => selected.has(e.id));

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function send() {
    setSending(true);
    const outcome = await sendPaymentReminders(portal, chosen.map((e) => e.id), extraNote);
    setSending(false);
    if (typeof outcome === 'string') {
      portal.flash('err', outcome);
      return;
    }
    setResult(outcome);
    setConfirming(false);
    setSelected(new Set());
    setExtraNote('');
  }

  return (
    <>
      <SectionLabel>PAYMENT REPORT</SectionLabel>
      {courses.length === 0 ? (
        <Empty>No courses published yet.</Empty>
      ) : (
        <>
          <div className="field" style={{ maxWidth: 520 }}>
            <label>Select course</label>
            <select value={courseId} onChange={(e) => { setCourseId(e.target.value); setSelected(new Set()); setResult(null); }}>
              <option value="">Select a course…</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({data.enrollments.filter((e) => e.courseId === c.id).length} enrolled)
                </option>
              ))}
            </select>
          </div>

          {!courseId ? (
            <Empty>Select a course above to see its students and their payments.</Empty>
          ) : enrollments.length === 0 ? (
            <Empty>No students have enrolled in this course yet.</Empty>
          ) : (
            <>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', margin: '14px 0 4px' }}>
              <button
                className="btn small secondary"
                onClick={() => setSelected(chosen.length === remindable.length ? new Set() : new Set(remindable.map((e) => e.id)))}
                disabled={remindable.length === 0}
              >
                {chosen.length === remindable.length && remindable.length > 0 ? 'Clear selection' : `Select all with balance due (${remindable.length})`}
              </button>
              <button className="btn small gold" disabled={chosen.length === 0} onClick={() => { setResult(null); setConfirming(true); }}>
                Send fee reminder ({chosen.length})
              </button>
              <span style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
                Tick the students below. Fully paid and withdrawn students can&apos;t be selected.
              </span>
            </div>
            {result && (
              <div className={`msg ${result.failed.length ? 'err' : 'ok'}`} style={{ marginTop: 8 }}>
                Reminder emailed to {result.sent} student(s).
                {result.failed.length > 0 && <> Could not send to: {result.failed.join(', ')}.</>}
                {result.skipped.length > 0 && <> Skipped: {result.skipped.join(', ')}.</>}
              </div>
            )}
            {enrollments.map((e) => {
              const st = studentById(data.students, e.studentId);
              const pays = paymentsForEnrollment(data.payments, e.id);
              return (
                <div className="panel" key={e.id} style={{ marginTop: 14 }}>
                  <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div>
                      {remindable.some((r) => r.id === e.id) && (
                        <label style={{ fontSize: 12, display: 'block', marginBottom: 4, cursor: 'pointer' }}>
                          <input type="checkbox" checked={selected.has(e.id)} onChange={() => toggle(e.id)} /> Send reminder
                        </label>
                      )}
                      <div className="serif" style={{ fontSize: 17 }}>{st ? st.name : e.studentId}</div>
                      <div style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
                        <span className="id-chip">{e.id}</span> {st ? `· ${st.email} · ${st.mobile}` : ''}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <AdmissionBadge status={e.status} />
                      <div style={{ marginTop: 4 }}><MoneySummary fee={e.fee} paid={totalPaid(data.payments, e.id)} /></div>
                    </div>
                  </div>
                  {pays.length === 0 ? (
                    <div className="sub" style={{ marginTop: 10 }}>No payment details submitted yet.</div>
                  ) : (
                    <div style={{ marginTop: 8 }}>
                      {pays.map((p) => (
                        <PaymentRow key={p.id + (p.commentUpdatedAt || '')} p={p} />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            </>
          )}
        </>
      )}

      {confirming && (
        <Modal onClose={sending ? () => {} : () => setConfirming(false)} maxWidth={560}>
          <h2 style={{ fontSize: 19, marginTop: 0 }}>Send fee reminder</h2>
          <div className="sub">
            An email from <strong>ishwariyogainstitute@gmail.com</strong> will be sent to each student&apos;s registered email address:
          </div>
          <ul style={{ margin: '10px 0', paddingLeft: 18, fontSize: 13 }}>
            {chosen.map((e) => {
              const st = studentById(data.students, e.studentId);
              const c = courseById(data.courses, e.courseId);
              return (
                <li key={e.id}>
                  {st ? st.name : e.studentId} &lt;{st?.email || 'no email'}&gt; — {c?.name}, balance {fmtMoney(balanceDue(data, e.id))}
                </li>
              );
            })}
          </ul>
          <div className="field">
            <label>Extra message (optional — added to the email)</label>
            <textarea rows={3} value={extraNote} onChange={(ev) => setExtraNote(ev.target.value)} disabled={sending} placeholder="e.g. Please pay by 20 December." />
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
            <button className="btn gold" onClick={send} disabled={sending}>{sending ? 'Sending…' : `Send to ${chosen.length} student(s)`}</button>
            <button className="btn secondary" onClick={() => setConfirming(false)} disabled={sending}>Cancel</button>
          </div>
        </Modal>
      )}
    </>
  );
}
