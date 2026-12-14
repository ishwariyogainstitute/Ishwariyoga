import { useNavigate } from 'react-router-dom';
import brandLogo from '../assets/ishwari-bp-logo.jpg';
import { usePortal } from '../lib/PortalContext';

const MAIN_SITE_URL = 'https://ishwariyogainstitute.in';

export default function TopBar({ showLogout = false }: { showLogout?: boolean }) {
  const navigate = useNavigate();
  const portal = usePortal();

  return (
    <div className="topbar">
      <div className="topbar-inner">
        {/* The logo returns to the Institute's main website, outside the portal. */}
        <a className="brand" href={MAIN_SITE_URL} aria-label="Go to the Ishwari Yoga Institute website" style={{ display: 'flex', alignItems: 'center' }}>
          <img
            src={brandLogo}
            alt="ISHWARI Yoga Institute | Breathing Point Integrative Therapy"
            className="brand-logo"
          />
        </a>
        <div className="topbar-actions">
          <a className="btn secondary small" href={MAIN_SITE_URL} style={{ textDecoration: 'none' }}>
            Home
          </a>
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
