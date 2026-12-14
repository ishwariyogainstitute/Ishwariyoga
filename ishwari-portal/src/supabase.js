import { createClient } from '@supabase/supabase-js';

// The publishable key is meant for browsers. Row Level Security decides who can
// read or write what. NEVER put the secret / service_role key in this project.
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
);

// Private bucket for photos, Aadhaar scans and payment proofs
export const DOCS_BUCKET = 'documents';