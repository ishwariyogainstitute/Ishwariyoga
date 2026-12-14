import { useState } from 'react';
import { SectionLabel, Empty } from '../../components/Common';
import StudentDetailModal from '../../components/StudentDetailModal';
import { usePortal } from '../../lib/PortalContext';
import type { Student } from '../../types';

/** Words in the search box; a student matches when every word is found in their
 *  name, e-mail, mobile number or student ID (so first name, second name or both work). */
function matches(s: Student, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return false;
  const haystack = `${s.name} ${s.email} ${s.mobile} ${s.id}`.toLowerCase();
  return words.every((w) => haystack.includes(w));
}

export default function AdminSearch() {
  const { data } = usePortal();
  const [query, setQuery] = useState('');
  const [viewing, setViewing] = useState<Student | null>(null);

  const trimmed = query.trim();
  const results = trimmed.length >= 2
    ? data.students.filter((s) => matches(s, trimmed)).sort((a, b) => a.name.localeCompare(b.name))
    : [];

  function courseCount(s: Student) {
    return data.enrollments.filter((e) => e.studentId === s.id).length;
  }

  return (
    <>
      <SectionLabel>SEARCH STUDENTS</SectionLabel>
      <div style={{ maxWidth: 520, marginBottom: 16 }}>
        <label htmlFor="student-search" style={{ display: 'block', marginBottom: 4 }}>First name or second name</label>
        <input
          id="student-search"
          type="search"
          autoFocus
          placeholder="e.g. Shweta or Vaikunthe"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{ width: '100%' }}
        />
      </div>

      {trimmed.length < 2 ? (
        <Empty>Type at least two letters of a student's first or second name.</Empty>
      ) : results.length === 0 ? (
        <Empty>No student matches “{trimmed}”.</Empty>
      ) : (
        <>
          <div className="sub" style={{ marginBottom: 8 }}>{results.length} student(s) found</div>
          <table>
            <tbody>
              <tr><th>Student ID</th><th>Name</th><th>Mobile</th><th>Email</th><th>Courses</th><th></th></tr>
              {results.map((s) => (
                <tr key={s.id}>
                  <td><span className="id-chip">{s.id}</span></td>
                  <td>{s.name}</td>
                  <td>{s.mobile || '—'}</td>
                  <td>{s.email}</td>
                  <td>{courseCount(s)}</td>
                  <td><button className="btn small secondary" onClick={() => setViewing(s)}>View</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {viewing && <StudentDetailModal key={viewing.id} student={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}
