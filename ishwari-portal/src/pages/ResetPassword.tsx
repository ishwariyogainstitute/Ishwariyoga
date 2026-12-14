import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import TopBar from '../components/TopBar';
import { supabase } from '../lib/supabase';

// Opened from the link in the "reset your password" email. Supabase signs the
// person in temporarily when the page loads, and they then choose a new password.
export default function ResetPassword() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setReady(!!data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') setReady(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  async function submit() {
    setError(null);
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setSaving(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setDone(true);
    await supabase.auth.signOut(); // make them log in with the new password
    window.setTimeout(() => navigate('/'), 2500);
  }

  return (
    <>
      <TopBar />
      <div className="wrap" style={{ maxWidth: 480, paddingTop: 40, paddingBottom: 40 }}>
        <div className="panel accent">
          <h2>Choose a new password</h2>
          {done ? (
            <div className="msg ok">Your password has been changed. Please log in with it.</div>
          ) : !ready ? (
            <div className="sub">
              This page works only from the link in the reset email. If the link has expired, request a new one from the
              login page.
            </div>
          ) : (
            <>
              {error && <div className="msg err">{error}</div>}
              <div className="field">
                <label>New password</label>
                <input
                  type="password"
                  placeholder="At least 6 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <button className="btn gold" style={{ width: '100%' }} onClick={submit} disabled={saving}>
                {saving ? 'Saving…' : 'Save password'}
              </button>
            </>
          )}
        </div>
      </div>
    </>
  );
}
