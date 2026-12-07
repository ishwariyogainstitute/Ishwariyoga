import { useNavigate } from 'react-router-dom';
import brandLogo from '../assets/ishwari-bp-logo.jpg';
import { usePortal } from '../lib/PortalContext';

export default function TopBar({ showLogout = false }: { showLogout?: boolean }) {
  const navigate = useNavigate();
  const portal = usePortal();

  return (
    <div className="topbar">
      <div className="topbar-inner">
        <div className="brand" onClick={() => navigate('/')}>
          <img
            src={brandLogo}
            alt="ISHWARI Yoga Institute | Breathing Point Integrative Therapy"
            className="brand-logo"
          />
        </div>
        <div className="topbar-actions">
          {!showLogout && (
            <button className="btn secondary small" onClick={() => navigate('/catalog')}>
              Browse courses
            </button>
          )}
          {showLogout && (
            <button
              className="btn secondary small"
              onClick={async () => {
                await portal.logout();
                navigate('/');
              }}
            >
              Log out
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export { brandLogo };
