import { useRef } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import TopBar from '../../components/TopBar';
import { PortalFlash } from '../../components/Common';
import Avatar from '../../components/Avatar';
import { usePortal } from '../../lib/PortalContext';
import StudentEnroll from './StudentEnroll';
import StudentEnrollments from './StudentEnrollments';
import StudentPayments from './StudentPayments';
import StudentResults from './StudentResults';
import StudentProfile from './StudentProfile';

function NavBtn({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <NavLink to={to} end className={({ isActive }) => (isActive ? 'active' : '')}>
      {children}
    </NavLink>
  );
}

export default function StudentShell() {
  const { currentStudent, updateMyPhoto, flash } = usePortal();
  const fileInput = useRef<HTMLInputElement>(null);
  if (!currentStudent) return null;

  async function onPhotoChosen(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const outcome = await updateMyPhoto(file);
    if (outcome.ok) flash('ok', 'Your profile picture has been updated.');
    else flash('err', outcome.error || 'Could not update your photo.');
  }

  return (
    <>
      <TopBar showLogout />
      <div className="shell">
        <div className="nav">
          <div className="nav-profile">
            <Avatar name={currentStudent.name} photoPath={currentStudent.photoPath} size={84} />
            <div className="navlabel" style={{ marginBottom: 0 }}>
              {currentStudent.name.toUpperCase()}
              <br />
              <span style={{ opacity: 0.7 }}>{currentStudent.id}</span>
            </div>
            <button className="photo-link" onClick={() => fileInput.current?.click()}>
              {currentStudent.photoPath ? 'Change photo' : 'Add photo'}
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              style={{ display: 'none' }}
              onChange={onPhotoChosen}
            />
          </div>
	  <NavBtn to="/portal/profile">My profile</NavBtn>
          <NavBtn to="/portal/enroll">Enroll in a course</NavBtn>
          <NavBtn to="/portal/enrollments">My enrollments</NavBtn>
          <NavBtn to="/portal/payments">Payment details</NavBtn>
          <NavBtn to="/portal/results">Results &amp; certificates</NavBtn>
          
        </div>
        <div className="main">
          <PortalFlash />
          <Routes>
            <Route index element={<Navigate to="/portal/enroll" replace />} />
            <Route path="enroll" element={<StudentEnroll />} />
            <Route path="enrollments" element={<StudentEnrollments />} />
            <Route path="payments" element={<StudentPayments />} />
            <Route path="results" element={<StudentResults />} />
            <Route path="profile" element={<StudentProfile />} />
          </Routes>
        </div>
      </div>
    </>
  );
}
