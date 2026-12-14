import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePortal } from '../../lib/PortalContext';
import { courseStatus, fmtDate, fmtMoney, parseDate } from '../../lib/utils';
import { enrollInCourse } from '../../lib/actions';
import { PaymentFields, emptyDraft, draftToInput, type PaymentDraft } from '../../components/PaymentUI';

export default function StudentEnroll() {
  const portal = usePortal();
  const navigate = useNavigate();
  const { data, currentStudent } = portal;

  const myCourseIds = new Set(
    data.enrollments.filter((e) => e.studentId === currentStudent?.id).map((e) => e.courseId)
  );
  const available = data.courses
    .filter((c) => courseStatus(c) !== 'completed' && !myCourseIds.has(c.id))
    .sort((a, b) => parseDate(a.startDate).getTime() - parseDate(b.startDate).getTime());

  const [selected, setSelected] = useState(available[0]?.id || '');
  const [draft, setDraft] = useState<PaymentDraft>(emptyDraft);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!currentStudent) return null;

  const course = available.find((c) => c.id === selected);
  const needsPayment = !!course && Number(course.fee) > 0;

  async function submit() {
    if (!selected) return;
    setError(null);
    setSaving(true);
    const problem = await enrollInCourse(portal, selected, needsPayment ? draftToInput(draft) : undefined);
    setSaving(false);
    if (problem) {
      setError(problem);
      return;
    }
    navigate('/portal/enrollments');
  }

  return (
    <div className="panel accent">
      <h2>Enroll in a course</h2>
      <div className="sub">Upcoming and ongoing courses are shown here. Completed courses can't be enrolled in.</div>
      {available.length === 0 ? (
        <div className="empty" style={{ border: 'none', padding: '10px 0' }}>
          No upcoming or ongoing courses available to enroll in right now — check back soon.
        </div>
      ) : (
        <>
          {error && <div className="msg err">{error}</div>}
          <div className="field">
            <label>Choose a course</label>
            <select value={selected} onChange={(e) => setSelected(e.target.value)} disabled={saving}>
              {available.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} — {courseStatus(c) === 'ongoing' ? 'ongoing, started' : 'starts'} {fmtDate(c.startDate)} — {fmtMoney(c.fee)}
                </option>
              ))}
            </select>
          </div>

          {needsPayment && (
            <fieldset>
              <legend>Payment details</legend>
              <div className="sub">
                Fee: {fmtMoney(course!.fee)}. You can pay in instalments — enter what you have paid so far. You can add
                later payments from My enrollments.
              </div>
              <PaymentFields draft={draft} onChange={setDraft} disabled={saving} />
            </fieldset>
          )}

          <button className="btn green" onClick={submit} disabled={saving}>
            {saving ? 'Enrolling…' : 'Enroll'}
          </button>
        </>
      )}
    </div>
  );
}
