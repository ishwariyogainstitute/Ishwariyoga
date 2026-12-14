import { useState } from 'react';
import { SectionLabel, Empty, StatusBadge, Modal, AdmissionBadge } from '../../components/Common';
import { usePortal } from '../../lib/PortalContext';
import RemoveEnrollmentModal from '../../components/RemoveEnrollmentModal';
import { courseById } from '../../lib/actions';
import { courseStatus, parseDate, fmtDate } from '../../lib/utils';
import { downloadCSV } from '../../lib/csv';
import { studentsForCourse, listTitle, studentListCSV, safeFileName, type StatusFilter } from '../../lib/studentLists';
import type { Course } from '../../types';

export default function AdminReports() {
  const { data } = usePortal();
  const [list, setList] = useState<{ course: Course; status: StatusFilter } | null>(null);

  const [studentId, setStudentId] = useState('');
  const [removingId, setRemovingId] = useState<string | null>(null);
  const studentsWithEnrollments = data.students
    .filter((s) => data.enrollments.some((e) => e.studentId === s.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  const studentEnrollments = data.enrollments
    .filter((e) => e.studentId === studentId)
    .sort((a, b) => a.enrolledAt.localeCompare(b.enrolledAt));

  const rows = data.courses
    .map((c) => {
      const enrs = data.enrollments.filter((e) => e.courseId === c.id);
      return {
        c,
        total: enrs.length,
        inReview: enrs.filter((e) => e.status === 'In Review').length,
        pending: enrs.filter((e) => e.status === 'Pending').length,
        active: enrs.filter((e) => e.status === 'Active').length,
        withdrawn: enrs.filter((e) => e.status === 'Withdrawn').length,
      };
    })
    .sort((a, b) => b.total - a.total || parseDate(a.c.startDate).getTime() - parseDate(b.c.startDate).getTime());

  function count(course: Course, status: StatusFilter, n: number) {
    if (n === 0) return <>0</>;
    return (
      <button
        className="num-link"
        title="Show the student list"
        onClick={() => setList({ course, status })}
      >
        {n}
      </button>
    );
  }

  const listRows = list ? studentsForCourse(data, list.course.id, list.status) : [];

  function download() {
    if (!list) return;
    const name = `${safeFileName(list.course.name)}_${list.status === 'all' ? 'all' : safeFileName(list.status)}.csv`;
    downloadCSV(name, studentListCSV(listRows));
  }

  return (
    <>
      <SectionLabel>APPLICATIONS BY COURSE</SectionLabel>
      {rows.length === 0 ? (
        <Empty>No courses published yet.</Empty>
      ) : (
        <>
          <table>
            <tbody>
              <tr><th>Course</th><th>Course status</th><th>Total applied</th><th>In Review</th><th>Pending</th><th>Active</th><th>Withdrawn</th></tr>
              {rows.map((r) => (
                <tr key={r.c.id}>
                  <td><div className="serif" style={{ fontSize: 15 }}>{r.c.name}</div></td>
                  <td><StatusBadge status={courseStatus(r.c)} /></td>
                  <td>{count(r.c, 'all', r.total)}</td>
                  <td>{count(r.c, 'In Review', r.inReview)}</td>
                  <td>{count(r.c, 'Pending', r.pending)}</td>
                  <td>{count(r.c, 'Active', r.active)}</td>
                  <td>{count(r.c, 'Withdrawn', r.withdrawn)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ marginTop: 10, fontSize: 12, color: 'var(--ink-soft)' }}>
            Click any number to see the list of students behind it, and download it as a spreadsheet (CSV).
          </div>
        </>
      )}

      <div style={{ marginTop: 28 }}>
        <SectionLabel>MANAGE A STUDENT&apos;S ENROLLMENT</SectionLabel>
        <div className="field" style={{ maxWidth: 520 }}>
          <label>Select student</label>
          <select value={studentId} onChange={(ev) => setStudentId(ev.target.value)}>
            <option value="">Select a student…</option>
            {studentsWithEnrollments.map((s) => (
              <option key={s.id} value={s.id}>{s.name} ({s.email})</option>
            ))}
          </select>
        </div>
        {studentId && studentEnrollments.length === 0 && <Empty>This student has no enrollments.</Empty>}
        {studentEnrollments.length > 0 && (
          <table>
            <tbody>
              <tr><th>Registration ID</th><th>Course</th><th>Status</th><th>Enrolled on</th><th></th></tr>
              {studentEnrollments.map((e) => {
                const c = courseById(data.courses, e.courseId);
                return (
                  <tr key={e.id}>
                    <td><span className="id-chip">{e.id}</span></td>
                    <td>{c ? c.name : '—'}</td>
                    <td><AdmissionBadge status={e.status} /></td>
                    <td>{fmtDate(e.enrolledAt.slice(0, 10))}</td>
                    <td>
                      <button className="btn small rust" onClick={() => setRemovingId(e.id)}>
                        {e.status === 'Withdrawn' ? 'Delete' : 'Withdraw / Delete'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {removingId && <RemoveEnrollmentModal enrollmentId={removingId} onClose={() => setRemovingId(null)} />}

      {list && (
        <Modal onClose={() => setList(null)} maxWidth={900}>
          <h2 style={{ fontSize: 19 }}>{listTitle(list.course, list.status)}</h2>
          <div className="sub" style={{ marginTop: 2 }}>{listRows.length} student(s)</div>
          <div style={{ overflowX: 'auto', marginTop: 12 }}>
            <table>
              <tbody>
                <tr>
                  <th>#</th><th>Student ID</th><th>Name</th><th>Mobile</th><th>Email</th>
                  <th>Registration ID</th>{list.status === 'all' && <th>Status</th>}<th>Enrolled on</th>
                </tr>
                {listRows.map((r, i) => (
                  <tr key={r.enrollment.id}>
                    <td>{i + 1}</td>
                    <td>{r.student ? <span className="id-chip">{r.student.id}</span> : '—'}</td>
                    <td>{r.student ? r.student.name : '—'}</td>
                    <td>{r.student ? r.student.mobile : '—'}</td>
                    <td>{r.student ? r.student.email : '—'}</td>
                    <td><span className="id-chip">{r.enrollment.id}</span></td>
                    {list.status === 'all' && <td><AdmissionBadge status={r.enrollment.status} /></td>}
                    <td>{fmtDate(r.enrollment.enrolledAt.slice(0, 10))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
            <button className="btn gold" onClick={download}>Download list (CSV)</button>
            <button className="btn secondary" onClick={() => setList(null)}>Close</button>
          </div>
        </Modal>
      )}
    </>
  );
}
