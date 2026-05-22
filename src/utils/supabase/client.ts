import { createClient } from '@jsr/supabase__supabase-js';
import { projectId, publicAnonKey } from './info';

const envUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const envAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseUrl = envUrl || `https://${projectId}.supabase.co`;
export const supabaseAnonKey = envAnonKey || publicAnonKey;

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
  },
});

export const apiBaseUrl =
  (import.meta.env.VITE_SUPABASE_FUNCTION_URL as string | undefined) ||
  `${supabaseUrl}/functions/v1/make-server-215f50be`;
