import { createClient, SupabaseClient } from '@supabase/supabase-js';

const cleanEnv = (val?: string): string => (val || '').trim().replace(/^["']|["']$/g, '');

// Retrieve public environment variables exposed via Vite or Node environment
const env = (typeof import.meta !== 'undefined' && (import.meta as any).env) || {};
const procEnv = typeof process !== 'undefined' && process.env ? process.env : {};

const initialSupabaseUrl = cleanEnv(
  env.VITE_SUPABASE_URL ||
  env.NEXT_PUBLIC_SUPABASE_URL ||
  procEnv.VITE_SUPABASE_URL ||
  procEnv.NEXT_PUBLIC_SUPABASE_URL
);

const initialSupabaseAnonKey = cleanEnv(
  env.VITE_SUPABASE_ANON_KEY ||
  env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  procEnv.VITE_SUPABASE_ANON_KEY ||
  procEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  procEnv.VITE_SUPABASE_PUBLISHABLE_KEY ||
  procEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
);

export function isValidSupabaseConfig(url?: string, anonKey?: string): boolean {
  const cleanUrl = cleanEnv(url);
  const cleanKey = cleanEnv(anonKey);
  return Boolean(
    cleanUrl &&
    cleanKey &&
    cleanUrl.startsWith('https://') &&
    !cleanUrl.includes('placeholder') &&
    !cleanUrl.includes('your-project-id') &&
    !cleanKey.includes('placeholder') &&
    !cleanKey.includes('your-anon-key')
  );
}

function buildClient(url: string, anonKey: string): SupabaseClient {
  return createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'adlead_crm_supabase_auth',
    },
  });
}

// Create real Supabase client immediately if build-time env vars are configured
export let supabase: SupabaseClient | null = isValidSupabaseConfig(
  initialSupabaseUrl,
  initialSupabaseAnonKey
)
  ? buildClient(initialSupabaseUrl, initialSupabaseAnonKey)
  : null;

let runtimeConfigPromise: Promise<SupabaseClient | null> | null = null;

export const isSupabaseConfigured = (): boolean => Boolean(supabase);

export const getSupabaseClient = (): SupabaseClient | null => supabase;

/**
 * Ensures the Supabase client is initialized.
 * If build-time VITE_/NEXT_PUBLIC_ variables were not injected, checks /api/config/public
 * so runtime server secrets (e.g. AI Studio Secrets, Cloud Run, Node server) work seamlessly.
 */
export async function ensureSupabaseClient(): Promise<SupabaseClient | null> {
  if (supabase) return supabase;
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return null;

  if (!runtimeConfigPromise) {
    runtimeConfigPromise = (async () => {
      try {
        const res = await fetch('/api/config/public', {
          method: 'GET',
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) return null;

        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) return null;

        const data = await res.json();
        if (isValidSupabaseConfig(data?.supabaseUrl, data?.supabaseAnonKey)) {
          supabase = buildClient(cleanEnv(data.supabaseUrl), cleanEnv(data.supabaseAnonKey));
          return supabase;
        }
        return null;
      } catch {
        return null;
      }
    })();
  }

  return runtimeConfigPromise;
}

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
