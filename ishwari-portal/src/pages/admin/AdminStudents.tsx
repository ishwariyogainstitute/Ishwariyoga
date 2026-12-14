import { useState } from 'react';
import { SectionLabel, Empty } from '../../components/Common';
import StudentDetailModal from '../../components/StudentDetailModal';
import { usePortal } from '../../lib/PortalContext';
import { fmtDate } from '../../lib/utils';
import type { Student } from '../../types';

export default function AdminStudents() {
  const { data } = usePortal();
  const [viewing, setViewing] = useState<Student | null>(null);

  const sorted = [...data.students].sort((a, b) => b.registeredAt.localeCompare(a.registeredAt));

  return (
    <>
      <SectionLabel>REGISTERED STUDENTS ({data.students.length})</SectionLabel>
      {sorted.length === 0 ? (
        <Empty>No students have registered yet.</Empty>
      ) : (
        <table>
          <tbody>
            <tr><th>Student ID</th><th>Name</th><th>Mobile</th><th>Email</th><th>Registered</th><th></th></tr>
            {sorted.map((s) => (
              <tr key={s.id}>
                <td><span className="id-chip">{s.id}</span></td>
                <td>{s.name}</td>
                <td>{s.mobile || '—'}</td>
                <td>{s.email}</td>
                <td>{fmtDate(s.registeredAt.slice(0, 10))}</td>
                <td><button className="btn small secondary" onClick={() => setViewing(s)}>View</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {viewing && <StudentDetailModal key={viewing.id} student={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}
