import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseConfigured = Boolean(url && anonKey);

// Klucz anon jest publiczny z założenia – dostęp do danych ogranicza RLS w bazie.
export const supabase = createClient(url ?? 'http://localhost:54321', anonKey ?? 'brak-klucza', {
  auth: {
    // logowanie hasłem – sesja nie przychodzi w adresie URL
    detectSessionInUrl: false,
    persistSession: true,
    autoRefreshToken: true,
  },
});
