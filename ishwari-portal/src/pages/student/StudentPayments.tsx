import { useState } from 'react';
import { SectionLabel, Empty, AdmissionBadge } from '../../components/Common';
import StudentPaymentSection from '../../components/StudentPaymentSection';
import { usePortal } from '../../lib/PortalContext';
import { courseById } from '../../lib/actions';

export default function StudentPayments() {
  const { data, currentStudent } = usePortal();
  const [chosen, setChosen] = useState('');
  if (!currentStudent) return null;

  const mine = data.enrollments
    .filter((e) => e.studentId === currentStudent.id)
    .sort((a, b) => b.enrolledAt.localeCompare(a.enrolledAt));
  // Default to the most recent enrollment until the student picks another.
  const selected = mine.find((e) => e.id === chosen) || mine[0];

  return (
    <>
      <SectionLabel>PAYMENT DETAILS</SectionLabel>
      {mine.length === 0 ? (
        <Empty>You haven't enrolled in any course yet.</Empty>
      ) : (
        <>
          <div className="field" style={{ maxWidth: 520 }}>
            <label>Select course</label>
            <select value={selected.id} onChange={(ev) => setChosen(ev.target.value)}>
              {mine.map((e) => {
                const c = courseById(data.courses, e.courseId);
                return (
                  <option key={e.id} value={e.id}>
                    {c ? c.name : 'Course'} ({e.id}) — {e.status}
                  </option>
                );
              })}
            </select>
          </div>
          <div style={{ marginTop: 6 }}>
            Enrollment status: <AdmissionBadge status={selected.status} />
          </div>
          <StudentPaymentSection key={selected.id} enrollment={selected} />
        </>
      )}
    </>
  );
}
