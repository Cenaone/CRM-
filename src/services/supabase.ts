import { createClient, SupabaseClient, User, Session } from '@supabase/supabase-js';

// Retrieve environment variables exposed via Vite or Node environment
const env = (typeof import.meta !== 'undefined' && (import.meta as any).env) || {};
const supabaseUrl = env.VITE_SUPABASE_URL || (typeof process !== 'undefined' && process.env?.VITE_SUPABASE_URL) || '';
const supabaseAnonKey = env.VITE_SUPABASE_ANON_KEY || (typeof process !== 'undefined' && process.env?.VITE_SUPABASE_ANON_KEY) || '';

export const isSupabaseConfigured = (): boolean => {
  return Boolean(
    supabaseUrl &&
    supabaseAnonKey &&
    supabaseUrl.startsWith('https://') &&
    !supabaseUrl.includes('placeholder') &&
    !supabaseAnonKey.includes('placeholder')
  );
};

// Create real Supabase client if configured, otherwise fallback gracefully
export const supabase: SupabaseClient | null = isSupabaseConfigured()
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'adlead_crm_supabase_auth',
      },
    })
  : null;

// Safe internal redirect validator (mitigates Open Redirect attacks)
export function sanitizeRedirectPath(path?: string | null): string {
  if (!path) return '/';
  const trimmed = path.trim();
  // Ensure path starts with a single '/' and does not start with '//' (protocol-relative URL)
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.includes('://')) {
    return trimmed;
  }
  return '/';
}
