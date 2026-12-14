import { useMemo, useState } from 'react';
import { Modal } from '../../components/Common';
import { usePortal } from '../../lib/PortalContext';
import { courseStatus, fmtDate } from '../../lib/utils';
import { courseDeletionImpact, deleteCourses } from '../../lib/actions';

// Courses with this name are never selected for deletion.
const KEEP_NAME = 'Batch 3 YCB Level 2 YTTC';
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Preview-and-confirm bulk delete of completed and ongoing courses. */
export default function CourseCleanup({ onClose }: { onClose: () => void }) {
  const portal = usePortal();
  const { data } = portal;

  const rows = useMemo(
    () =>
      data.courses
        .filter((c) => courseStatus(c) !== 'upcoming')
        .map((c) => ({ course: c, status: courseStatus(c), kept: norm(c.name) === norm(KEEP_NAME), impact: courseDeletionImpact(data, c.id) }))
        .sort((a, b) => a.course.startDate.localeCompare(b.course.startDate)),
    [data]
  );
  const keptCourses = data.courses.filter((c) => norm(c.name) === norm(KEEP_NAME));

  const [chosen, setChosen] = useState<Set<string>>(() => new Set(rows.filter((r) => !r.kept).map((r) => r.course.id)));
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);

  const picked = rows.filter((r) => chosen.has(r.course.id));
  const totals = picked.reduce(
    (t, r) => ({
      enrollments: t.enrollments + r.impact.enrollments,
      payments: t.payments + r.impact.payments,
      results: t.results + r.impact.results,
      certificates: t.certificates + r.impact.certificates,
    }),
    { enrollments: 0, payments: 0, results: 0, certificates: 0 }
  );

  function toggle(id: string) {
    setChosen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function run() {
    setBusy(true);
    const err = await deleteCourses(portal, picked.map((r) => r.course.id));
    setBusy(false);
    if (err) portal.flash('err', err);
    else onClose();
  }

  return (
    <Modal onClose={busy ? () => {} : onClose} maxWidth={860}>
      <h2 style={{ marginTop: 0 }}>Delete completed &amp; ongoing courses</h2>
      <div className="sub">
        Upcoming courses are not listed and will be kept. {keptCourses.length > 0 ? (
          <>Kept: <strong>{keptCourses.map((c) => c.name).join(', ')}</strong>.</>
        ) : (
          <>No course named “{KEEP_NAME}” was found — check the spelling before deleting.</>
        )}
      </div>
      {rows.length === 0 ? (
        <div className="empty">No completed or ongoing courses.</div>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table>
            <tbody>
              <tr>
                <th>Delete</th><th>Course</th><th>Dates</th><th>Status</th>
                <th>Enrolled</th><th>Payments</th><th>Results</th><th>Certificates</th>
              </tr>
              {rows.map((r) => (
                <tr key={r.course.id} style={r.kept ? { background: '#EEF5EA' } : undefined}>
                  <td>
                    <input type="checkbox" checked={chosen.has(r.course.id)} disabled={busy} onChange={() => toggle(r.course.id)} />
                  </td>
                  <td>{r.course.name}{r.kept && <span style={{ marginLeft: 6, fontSize: 11 }}>(kept by default)</span>}</td>
                  <td>{fmtDate(r.course.startDate)} – {fmtDate(r.course.endDate)}</td>
                  <td>{r.status}</td>
                  <td>{r.impact.enrollments}</td>
                  <td>{r.impact.payments}</td>
                  <td>{r.impact.results}</td>
                  <td>{r.impact.certificates}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="msg err" style={{ marginTop: 12 }}>
        This will permanently delete {picked.length} course(s) with {totals.enrollments} enrollment(s),{' '}
        {totals.payments} payment record(s), {totals.results} result(s) and {totals.certificates} certificate(s),
        including uploaded certificate files and payment screenshots. Student accounts are kept. This cannot be undone.
      </div>
      <div className="field">
        <label>Type DELETE to confirm</label>
        <input value={typed} onChange={(e) => setTyped(e.target.value)} disabled={busy} />
      </div>
      <button className="btn rust" disabled={busy || picked.length === 0 || typed.trim() !== 'DELETE'} onClick={run}>
        {busy ? 'Deleting…' : `Delete ${picked.length} course(s)`}
      </button>{' '}
      <button className="btn secondary" onClick={onClose} disabled={busy}>Cancel</button>
    </Modal>
  );
}
