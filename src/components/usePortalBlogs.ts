import { useEffect, useState } from 'react';

// Same two values as VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in the
// portal's .env file. The publishable key is safe in a web page.
// NEVER put the secret / service_role key here.
const SUPABASE_URL = 'https://YOUR-PROJECT.supabase.co';
const SUPABASE_KEY = 'YOUR-PUBLISHABLE-KEY';

export interface PortalBlog {
  id: string;
  title: string;
  summary: string;
  content: string;
  category: string;
  date: string;
  readTime: string;
  author: string;
  image: string;
}

const toBlog = (r: any): PortalBlog => ({
  id: `portal-${r.id}`,
  title: r.headline,
  summary: r.subject,
  content: r.content,
  category: 'Institute Blog',
  date: new Date(r.published_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
  readTime: `${Math.max(1, Math.ceil(r.content.trim().split(/\s+/).length / 200))} min read`,
  author: r.author,
  image: '',
});

let cache: PortalBlog[] | null = null;

/** Blogs published from the portal. The database returns published ones only. */
export function usePortalBlogs() {
  const [portalBlogs, setPortalBlogs] = useState<PortalBlog[]>(cache ?? []);
  const [loading, setLoading] = useState(cache === null);

  useEffect(() => {
    // Safety net: never send anything except a publishable key.
    if (!SUPABASE_KEY.startsWith('sb_publishable_')) {
      console.error('usePortalBlogs: SUPABASE_KEY must be the sb_publishable_ key.');
      setLoading(false);
      return;
    }
    let active = true;
    fetch(`${SUPABASE_URL}/rest/v1/rpc/get_published_blogs`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: '{}',
    })
      .then((res) => {
        if (!res.ok) throw new Error(`Blogs request failed: ${res.status}`);
        return res.json();
      })
      .then((rows: any[]) => {
        cache = rows.map(toBlog);
        if (active) setPortalBlogs(cache);
      })
      .catch(console.error)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return { portalBlogs, loading };
}
