import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Klient Supabase z kluczem service_role – tylko dla skryptów (lokalnie z .env albo w GitHub Actions).
 * Ten klucz omija RLS: nigdy nie trafia do frontendu.
 */
export function adminClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Brak SUPABASE_URL lub SUPABASE_SERVICE_ROLE_KEY (plik .env lub GitHub Secrets).');
  }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

type Res<T> = { data: T | null; error: { message: string } | null };

/** Wynik zapytania albo wyjątek z opisem. */
export function must<T>(res: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data as NonNullable<T>;
}

/** Jak must, ale brak wiersza (maybeSingle) to null, nie błąd. */
export function mustMaybe<T>(res: Res<T>, what: string): T | null {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}

export function parseYear(arg: string | undefined, fallback = new Date().getUTCFullYear()): number {
  if (!arg) return fallback;
  const y = Number(arg);
  if (!Number.isInteger(y) || y < 1950 || y > 2100) throw new Error(`Niepoprawny rok: ${arg}`);
  return y;
}
