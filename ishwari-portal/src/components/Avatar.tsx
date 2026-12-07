import { useEffect, useState } from 'react';
import { getStudentFileUrl } from '../lib/uploads';

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/** Round profile picture. Falls back to the student's initials when there is
 *  no photo yet or it cannot be loaded. */
export default function Avatar({ name, photoPath, size = 72 }: { name: string; photoPath?: string; size?: number }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setUrl(null);
    if (!photoPath) return;
    getStudentFileUrl(photoPath)
      .then((u) => { if (!cancelled) setUrl(u); })
      .catch((e) => console.error('Could not load profile picture', e));
    return () => { cancelled = true; };
  }, [photoPath]);

  return (
    <div className="avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}>
      {url ? <img src={url} alt={`${name} profile`} /> : <span>{initials(name)}</span>}
    </div>
  );
}
